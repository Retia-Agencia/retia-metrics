---
id: 589
etapa: accesos
serves: "pedido de gerencia, 30-dic-2026"
depends: []
status: en main  # 30-dic: #460 en producción (0232 y 0233) y las dos cuentas creadas. Probado viendo como cada una: rutas, y que la cédula no sale en fichas. Falta que entren y la medida de uso del 30-ene-2027
pedido_por: "Gerencia, 30-dic-2026: «un usuario solo de ver, que pueda consultar los interesados con lo que respondieron, de dónde llegó cada uno, qué closer lo lleva, sus llamadas y si compró»"
usuarios: "dos cuentas externas: un proveedor que maneja WhatsApp en los lanzamientos y una persona que mira métricas"
pantalla: "Leads, Deals y Calls para la consulta comercial; el Hub para la cuenta de métricas; se configura en Ajustes › Usuarios"
medida_de_uso: "páginas abiertas por esas cuentas a los 30 días"
---

# 589 · Cuentas de solo lectura

## Por qué

Hoy no hay forma de dar acceso a un externo sin darle también escritura: todo rol que ve leads los puede cambiar, y el que
menos cambia (customer success) no ve llamadas ni ventas.

## Decisión (30-dic)

1. **Marca `users.solo_lectura`** (boolean, `false` por defecto), configurable por usuario en Ajustes › Usuarios por el molde de
   catálogo, con rastro. Se suma a cualquier rol: no cambia qué ve, le quita toda escritura. El developer no la admite (ADR 0025).
2. **Rol nuevo `consulta`, «Consulta comercial»**: ve Leads (con envíos, respuestas, origen y ficha), Deals (todos los dueños, con
   sus compras) y Calls, en todos los programas activos; admite alcance por programa como el gerente. Siempre es de solo
   lectura, tenga o no la marca. **No** ve Inbox, Hub, Students, Recursos, Programa, Media, Ajustes, comisiones ni la
   administración de usuarios, ni abre esas rutas por URL (404), y no puede operar como closer.
3. **Una sola pregunta** en `lib/auth/roles.ts` (`esDeSoloLectura({ rol, soloLectura })`) y **una sola reja**: la de
   `requireSession`, la misma de «Ver como». La marca se lee de `users` en cada emisión de la sesión, igual que el rol.
4. **MCP:** quien es de solo lectura conecta su IA solo con scope de lectura. Un token de escritura emitido antes deja de
   escribir en la siguiente llamada. Consultas SQL (`consultar_datos`) y herramientas dan lo mismo que sus pantallas.
5. **La interfaz no ofrece lo que el servidor va a negar:** para una cuenta de solo lectura no salen los botones de escribir de
   las pantallas que ve (Leads, Deals, Calls y Hub). Donde esconderlos exija tocar cada componente, basta un aviso fijo de «solo
   lectura» como el de la suplantación y el mensaje del servidor; el PR dice cuáles quedaron así.
6. Lo propio de la cuenta (cerrar sesión, tema, conectar o desconectar su IA) sigue funcionando.

7. **`consulta` no ve la cédula** (dueño del CRM, 30-dic). Ve correo, teléfono y respuestas del formulario. La cédula no sale del
   servidor (fichas, MCP, SQL) y nadie se encuentra por ella, ni por unos dígitos: `veCedula` en `lib/auth/roles.ts`.
8. **`consulta` tampoco recibe los archivos y notas de la persona ni los comprobantes de sus pagos** (mínimo acceso, 30-dic; no
   lo pedía el encargo): un RUT o un pantallazo traen el documento. `abreArchivosDelLead`, en las dos fichas, la ruta que abre el
   archivo, el historial del deal, el MCP y SQL.
9. **Queda abierto:** si un formulario pregunta el documento, esa respuesta sí le llega. Nada en el CRM marca qué pregunta es la
   cédula (`submissions.respuestas` guarda el texto literal de la pregunta) y no se adivina por el texto.

## Done cuando

- [ ] `consulta` no recibe la cédula, los anexos ni los comprobantes por ficha, archivo, MCP ni SQL, y buscar una cédula entera o
      parte de ella no le devuelve a nadie. Los demás roles siguen igual.
- [ ] Una server action de escritura forjada por una cuenta de solo lectura responde 403, con el rol `consulta` y con otro rol
      más la marca; una lectura pasa.
- [ ] Ningún route handler ni acción del MCP escribe para esa cuenta.
- [ ] `consulta` abre Leads, Deals y Calls, y recibe 404 en Inbox, Hub, Students, Recursos, Programa, Media y Ajustes.
- [ ] Ve los deals y llamadas de todos los dueños.
- [ ] `docs/structure.md` §8, `docs/mcp.md`, `docs/overview.md` §4 y las guías de `docs/manuales/` que apliquen, al día.
- [ ] CI verde.
