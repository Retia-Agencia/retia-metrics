# 0149: «Opera como closer» suma la operación de closer a cualquier rol, sin quitarle nada

- **Estado:** aceptado, 7-dic-2026 (desarrollo). Se construye en el ticket 519.
- **Enmienda:** ADR 0084 (la capacidad ya no es solo del gerente en la práctica: abre las pantallas de operación a
  cualquier rol que la admita) y ADR 0148 (su punto 5 se conserva: quien no administra necesita membresía).
- **Enmendado por:** ADR 0154 (los enlaces preguntan por deal; la marca no cambia la entrada ni las secciones del rol) y
  ADR 0119 punto 7 (cada acción del MCP usa la puerta de su pantalla).
- **Confirma:** ADR 0003 (las rutas de administración siguen disjuntas), ADR 0025 (el developer no necesita nada),
  ADR 0075 (quien no administra ve sus deals), ADR 0107 (media nunca trabaja leads).

## Contexto

Customer success A es Customer Success y quiere vender: cerrar ventas por WhatsApp, settear en diciembre para llenar cupos,
ser dueño de deals y registrar la venta con su soporte. Hoy esas ventas no quedan en el CRM. Cambiarle el rol a closer
no sirve: perdería el onboarding de todos los students (`puedeMarcarOnboarding`) y los avisos de estudiante nuevo, que
son del CS.

La capacidad ya existía a medias: `trabajaLeads` acepta `operaComoCloser` en cualquier rol menos media y Ajustes ›
Usuarios deja encenderla a un CS. Pero las pantallas y acciones de operación pedían ROL
(`requireRole("gerente", "closer")`, `ROLES_DE_OPERACION`), así que un CS con la bandera rebotaba en todas, y si
entraba, `puedeMarcarOnboarding` le quitaba el onboarding general.

## Decisión

1. **La operación se abre por capacidad, no por lista de roles.** `abreOperacion(sujeto)` en `lib/auth/roles.ts`:
   `puedeVerOperacion(rol)` (gerente, closer, developer) o `trabajaLeads(sujeto)`. La usan
   `paginaDeOperacion` / `programaDeOperacion` (`lib/auth/page-guards.ts`), `requireOperacion` /
   `requireOperacionDeLectura` (`lib/auth/guards.ts`) y `abreOperacionMcp` (adaptadores MCP). Aplica a Inbox, Leads,
   Deals (tablero, ficha, acciones, CSV), Calls (y su CSV), Recursos y colgar llamadas de Calendly.
2. **No aplica** a la configuración del programa, Próxima cohorte ni objetivos: siguen siendo de gerente y closer por
   rol. El menú no le ofrece Próxima cohorte a quien entra solo por la capacidad.
3. **El programa sigue exigiendo membresía a quien no administra** (ADR 0148 punto 5). `operaEnPrograma`
   (`lib/auth/operacion.ts`) no lee nada para gerente, closer y developer (su alcance ya lo decidió `programasVisibles`)
   y, para quien entra solo por la capacidad, pregunta `esDuenoPosible`, la única lectura de
   `trabajaLeadsEnPrograma`. Lo usan las pantallas de operación (404 fuera de eso) y `crearDealAMano` (403).
   **Un solo resolvedor para todo lo demás:** `programaOperativo` / `programaOperativoPorSlug` / `programasOperativos`
   (`lib/auth/operacion.ts`) = alcance de la sesión + `operaEnPrograma`. Lo usan toda acción, CSV y herramienta o
   acción MCP de operación (incluidos `preparar_accion` y `confirmar_cambio`, que vuelve a preguntar al confirmar);
   una operación por id deriva el `programId` de su fila (`exigirDealVisible`, `exigirLlamadaVisible`,
   `exigirAbonoVisible` de `lib/deals/alcance.ts`, puerta `"operacion"` por defecto). El onboarding por rol usa la
   puerta `"alcance"` y la pestaña Programa, `"ficha"`. Así perder la membresía corta también los deals de los que ya era dueño.
4. **El alcance de datos es el de quien no administra.** `alcanceDeDeals` y `alcanceDeInbox` deciden por
   `esAdministrador`: un CS o un paid trafficker con la capacidad ve sus deals, los sin dueño para reclamarlos y sus
   llamadas, nunca los del equipo. Ninguna consulta de alcance compara el rol con `closer`.
5. **Lo del rol no se pierde.** La pregunta "¿su ROL marca el onboarding de todo el programa?" es
   `marcaOnboardingDelPrograma` en `lib/auth/roles.ts` (se evalúa con la capacidad apagada), y `puedeMarcarOnboarding`
   ya no corta a quien trabaja leads. Los avisos de estudiante nuevo siguen siendo del CS. El menú suma las pestañas de
   closer a Students y Mi espacio.
6. **La ficha del lead se abre por capacidad.** `abreFichaDeLead` = `abreOperacion` o `puedeVerFichaDeLead` (el CS
   por su rol, en la vista básica que sigue decidiendo `veSoloLoBasicoDelLead`). Su programa es
   `programaDeFichaDeLead`: operativo para quien opera, alcance para quien entra por rol. Lo usan la página
   (`paginaDeFichaDeLead`), `fijarCedulaAccion` (`requireFichaDeLead`) y `ficha_de_lead` del MCP.
   **Enmienda del 15-dic (desarrollo: «Customer Success debería poder ver la pestaña de Leads también»):** la lista Leads y
   `buscar_leads` se abren con la misma pregunta, `abreFichaDeLead`. El CS ya abría la ficha de cualquier persona de sus
   programas; le faltaba la lista para llegar a ella. La ve en la vista básica: sin la sección «Posibles duplicados», donde
   confirma o separa quien trabaja el deal (la marca en la persona sí la ve, igual que en la ficha), y sin los enlaces de citas que llegan como respuesta. Deals, Calls e Inbox siguen cerrados.

## Consecuencias

- Un CS con la capacidad y membresía activa reclama, es dueño, registra llamadas y abonos y crea deals a mano en sus
  programas; su comisión sale del dueño del deal por línea vendida (ADR 0137 §9).
- Un paid trafficker con la capacidad y sin membresía no opera ningún programa aunque lo vea por su alcance de pauta.
- Media sigue sin trabajar leads aunque el dato `operaComoCloser` llegue en verdadero.
- No cambia: round-robin y Calendly (solo si se le asigna un Calendly en su membresía, decisión aparte), setter por
  defecto, atribución de captación. Escribir líneas o abonos en el deal de otro dueño sigue siendo del dueño o de
  gerencia (`puedeTrabajarDeal`).
