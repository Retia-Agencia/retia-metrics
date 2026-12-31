# 0154: El enlace a un deal pregunta por ese deal, y «Opera como closer» no cambia las pantallas del rol

- **Estado:** aceptado, 9-dic-2026 (desarrollo: customer success A «tiene que volver a ver la pantalla que veía antes como customer success»).
- **Enmienda:** ADR 0149 (precisa qué significa «sin quitarle nada») y ADR 0075 (la regla del dueño también decide los enlaces).
- **Confirma:** ADR 0025, 0107, 0148 y 0149 puntos 2 a 4.

## Contexto

A customer success A (Customer Success) se le encendió «Opera como closer» y, al presionar una persona en Students, veía «No
encontramos eso». Students trae los students de **todos** los dueños y decidía el enlace con una pregunta de la sesión:
«¿trabaja leads?». La ficha del deal decide con una pregunta del deal: «¿es suyo o no tiene dueño?». Con la marca, la primera
pasó a «sí» para toda la lista y el nombre dejó de abrir la ficha de la persona.

Medido en producción ese día: solo podía abrir unos pocos students de Comunicarte. **No era solo de la marca:** un closer
tenía el mismo 404 con los students de otro closer. El mismo enlace salía en la ficha de la persona (deals y compras), Calls,
el CSV de Grain, el MCP (`students`, `ficha_de_lead`) y los avisos de «ya tiene un deal abierto».

Al revisar rol por rol aparecieron cosas que la marca sí **quitaba**: la pantalla de entrada del CS (Students pasaba a Mi
espacio) y la sección Canales del paid trafficker. Y otras que prometía y no daba: configurar su propio evento de Calendly,
abrir comprobantes como paid trafficker y crear personas desde el MCP.

## Decisión

1. **Todo enlace a un deal pregunta por ese deal, con la misma función que abre la ficha:** `abreFichaDeDeal(actor, deal)`
   en `lib/auth/alcance-deals.ts` = `abreOperacion` y `dealVisiblePara`. Nunca una pregunta de la sesión sobre una lista
   que trae deals de varios dueños. Para una acción que solo tiene el id, `abreDealPorId` (`lib/deals/alcance.ts`).
   Sin acceso no hay enlace ni color de enlace; el dato se sigue viendo, y un aviso dice qué hacer (pedirle a gerencia).
2. **La pantalla del rol no cambia con la marca.** La entrada (`rutaInicial`) y a dónde lleva el nombre en Students los
   decide el rol. Para el CS el nombre y la cédula abren siempre la ficha de la persona; el resto de la fila abre el deal si
   puede. Para quien opera por su rol, el nombre abre el deal si puede y, si no, la ficha de la persona.
3. **Una sección que es del rol no se condiciona a «no trabaja leads».** Canales es de quien maneja pauta sin administrar, con
   o sin marca, y no depende de una membresía.
4. **Lo que es de trabajar leads se abre por capacidad también en los bordes:** evento de Calendly propio (`requireOperacion`),
   comprobantes (`requireFichaDeLead`) y `crear_persona` del MCP (`trabajaLeadsEnMcp`).
   Los comprobantes **no** se limitan por dueño: la ficha de la persona los muestra a quien la abre en su programa, y
   Customer Success los revisa para todos sus students. Limitarlos por dueño le quitaría algo de su rol.
   **Enmienda del 14-dic (ticket 560, decisión 2 del 561):** eso vale para los roles que ven el programa entero (Customer
   Success, con o sin la marca, y gerencia). Quien opera con alcance de dueño (el closer, o quien opera solo por la marca
   sin un rol que vea el programa) ve del deal de otro closer solo su etapa y su dueño: ni llamadas, ni compras, ni abonos
   ni comprobantes, porque revelan montos (`fichaDeLeadParaActor`, `DealDeOtroCloser`).
5. **Los avisos de pendientes por WhatsApp les llegan también a quienes operan como closer** (desarrollo, 9-dic), con sus deals y en
   los programas que operan (`programasOperativos`). Antes salían solo para el rol closer. Necesitan un número en Ajustes ›
   Usuarios. El developer no los recibe: cumple `trabajaLeads` por acceso total, no porque venda.

## Qué puede cada combinación

| Rol | Marca | Entra a | Nombre en Students | Deal propio · sin dueño · ajeno |
|---|---|---|---|---|
| Developer | no aplica | Hub | deal | sí · sí · sí |
| Gerente | con o sin | Hub | deal | sí · sí · sí |
| Closer | no aplica | Mi espacio | deal si puede; si no, persona | sí · sí · no |
| Customer Success | no | Students | persona | no · no · no |
| Customer Success | sí, con membresía | Students | persona | sí · sí · no |
| Paid Trafficker | no | Mi espacio › Canales | no ve Students | no · no · no |
| Paid Trafficker | sí, con membresía | Mi espacio › Canales | no ve Students | sí · sí · no |
| Paid Trafficker | sí, sin membresía | Mi espacio › Canales | no ve Students | no · no · no |
| Media | no se le puede encender | Media | no ve Students | no · no · no |

## Consecuencias

- Una lista nueva con deals de varios dueños tiene que traer `ownerUserId` para poder enlazar.
- Al agregar una condición con `trabajaLeads`, la pregunta de revisión es: ¿esto le quita algo a un rol cuando se enciende la
  marca? Lo cuidan `tests/alcance-deals.test.ts`, `tests/roles.test.ts` y `tests/mi-espacio-secciones.test.ts`, que
  recorren todos los roles con y sin ella.
