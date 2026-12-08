# 0150: La puerta del programa de una acción MCP es la de su pantalla

- **Estado:** aceptado, 8-dic-2026 (Mani). Se construye en el ticket 386.
- **Enmienda:** ADR 0149 punto 3 («Solo el onboarding por rol usa la puerta `"alcance"`»): la lista deja de ser una
  enumeración cerrada y pasa a ser una regla.
- **Confirma:** ADR 0149 puntos 1 a 3 para toda acción de operación (Inbox, Leads, Deals, Calls, Recursos), ADR 0025
  (el developer no necesita nada), ADR 0048 y 0094 (programa visible = alcance del usuario).

## Contexto

La configuración del MCP (ticket 386, tanda C1, #214) expuso `guardar_objetivo` y `quitar_objetivo`. En la app, el paid
trafficker edita los objetivos de pauta de la cohorte desde la pestaña Programa. Esa pantalla se abre por rol
(`leePrograma`), y `lib/catalogo/objetivos.ts` exige el programa en su alcance (`exigirProgramaEnAlcance`), sin
membresía de operación.

En el MCP, en cambio, toda acción preguntaba por defecto el programa OPERATIVO (`programaOperativoMcp`, ADR 0149). Ese
programa exige «Opera como closer» con membresía a quien no administra. Así, al paid trafficker el MCP le negaba lo que
la app le permite: `editaObjetivosEnMcp` lo escondía salvo con esa capacidad, que no tiene nada que ver con pauta. El
0149 cerró la lista de `puerta: "alcance"` al onboarding para que nadie abriera programas a mano. El cierre era
correcto como freno, pero su forma de lista obliga a un ADR por cada pantalla que se abre por rol. La tanda C2
(programa y cohortes) ya traería el siguiente.

## Decisión

1. **La puerta de una acción MCP es la de la pantalla dueña de su dato.** Si la acción corresponde a una pantalla de
   operación (las del 0149 punto 1), pregunta el programa operativo (`"operacion"`, el valor por defecto). Si
   corresponde a una pantalla que se abre por rol y valida el programa contra el alcance, pregunta la puerta de esa
   pantalla. El onboarding de Students usa los programas visibles y pide `"alcance"`. Las acciones de la pestaña
   Programa (objetivos, umbrales y, cuando entre, la configuración de programa y cohortes) piden `"ficha"`: la
   `programaDeLaFichaPorSlug` de la pantalla, que además de los visibles deja entrar a administración a programas
   inactivos.
2. **La regla se verifica contra la función de la pantalla, no contra el criterio de quien escribe la acción.** Una
   acción declara `"alcance"` o `"ficha"` solo si la función de `lib/` que llama ya exige el programa en alcance
   (`exigirProgramaEnAlcance` o equivalente), o si su pantalla se abre por rol con esa reja. Si la función de `lib/` no
   valida el programa, la acción se queda en `"operacion"`.
3. **La capacidad del MCP es la de la pantalla, sin condiciones extra.** `editaObjetivosEnMcp` vuelve a ser
   `editaObjetivo` a nivel de lista (administración, o quien maneja pauta), y cada fila decide la mitad de pauta en
   `lib/catalogo/objetivos.ts`, igual que la pantalla. Copiar objetivos (`esAdministrador`) y guardar umbrales
   (`configuraPrograma`) no cambian de quién. Cambian solo de puerta: para quien administra, la
   única diferencia es que ahora también entra a sus programas inactivos, como en la pantalla.

## Consecuencias

- Un paid trafficker guarda y quita objetivos de métricas de pauta (`dePauta` en `DEFINICION_METRICAS_OBJETIVO`) en
  los programas de su alcance desde el MCP, sin «Opera como closer». Un objetivo que no es de pauta le responde 403,
  y un programa fuera de su alcance responde «No existe esa cohorte en este programa.».
- Media y customer success siguen sin ver las acciones de objetivos: `editaObjetivo` les responde falso.
- Ninguna acción de operación cambia: reclamar, mover, registrar llamadas y abonos siguen exigiendo membresía a quien
  no administra.
- Toda acción nueva del MCP declara su puerta mirando su pantalla. Quien revisa el código confirma en la función de
  `lib/` que la reja de alcance existe antes de aceptar un `"alcance"` o un `"ficha"`.
