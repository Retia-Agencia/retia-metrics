# 0119: El MCP hace lo mismo que la pantalla, según el rol, pero rápido y en grandes cantidades

- **Estado:** aceptado · 6-nov-2026 · **Reescrito:** 10-dic-2026 (desarrollo, grill del ticket 538). Lo nuevo se construye en los
  tickets 539 a 548; hasta que cada uno cierre, lo que hace hoy lo dice el código. **Enmendado:** 14-dic-2026 (desarrollo,
  decisión 10 del ticket 561): la vista de rol conserva la escritura (punto 6). **Enmendado:** 14-dic-2026 (desarrollo,
  decisiones 1 a 6 del ticket 561; tickets 556 y 560, PR #336): qué lee cada rol del trabajo ajeno (punto 17).
- **Reemplaza:** 0129 (puerta total), 0134 (cesión de un deal), 0144 (reja central), 0150 (puerta de la pantalla) y 0152
  (listas paginadas). Salen del repo con el ticket 539; su historia queda en git.
- **Se lee con:** ADR 0135 (cómo lee con SQL), ADR 0117 (deshacer), ADR 0042 (rastro) y `docs/mcp.md` (cómo se mantiene).

## Contexto

La IA de cada persona sirve para tres cosas: cambiar muchas cosas a la vez, encontrar datos raros y consultar métricas. El
MCP ya cubría casi toda la app, pero de a un registro: 63 de las 64 acciones reciben un solo objetivo, así que corregir 50
deals tomaba unas cien llamadas, y el SQL libre solo alcanzaba 9 vistas para tres roles. Una corrección de una línea, quitar
una cita duplicada, pidió dos rodeos. Además, las reglas estaban repartidas en seis ADR que se enmendaban entre sí.

## Decisión

**La regla general**
1. **Capacidad de la app = capacidad del MCP, por rol.** Lo que una persona ve o cambia en una pantalla, lo ve o cambia por
   el MCP, más rápido y en lote. Una capacidad nueva de la app entra al MCP en el mismo PR; la vigila un guardián.
2. **Leer va más allá de la pantalla:** toda columna se puede consultar menos las secretas, cada rol en las filas que le
   tocan (ADR 0135).
3. **Excepciones, y no hay más:**
   - *Secretos:* ni se leen ni se cambian, tampoco el developer. Lo cierran los permisos por columna de la base.
   - *Accesos* (usuarios, roles, programas de una persona, tokens, suplantar, los WhatsApp personales que reciben avisos):
     se consultan, pero se cambian solo en la app. La IA lee texto que escribe cualquiera en un formulario, y ese texto
     podría pedirle que dé un acceso.
   - *Archivos:* se suben y se descargan en la app.
   - *Recursos de todos los programas* (los globales, sin programa): se crean y se editan solo en la app. Son de la
     administración global; el MCP solo cambia los recursos de un programa (`lib/mcp/acciones/recursos.ts`).
   - *Correcciones que la app todavía no tiene* y el MCP sí: correo y teléfono de una persona, comisión de una línea,
     y cita de Calendly duplicada (ticket 546). El setter de una cita no se corrige: el 544 se descartó.
4. **El MCP no inventa reglas de negocio.** Lo que la app no permite tampoco entra aquí, salvo la lista anterior. Por eso un
   closer no cede su deal: lo reasigna quien administra, y la cita pendiente sigue al nuevo dueño.

**Identidad y permisos**
5. **Un solo servidor, dentro de la app de Next,** para cualquier proveedor de IA. Una herramienta es un adaptador: valida,
   arma el actor y llama a `lib/`. No escribe SQL propio ni repite un predicado.
6. **Cada persona entra como ella misma.** El token es de un usuario; rol y alcance se leen de la base en cada llamada. El
   permiso es rol ∩ scope (`lectura` o `escritura`). El servidor de autorización es el CRM, con Google, PKCE y CIMD. «Ver
   como» a una persona (`usuario:<id>`) solo lee. La vista de rol (`vista: "closer"`) sí escribe, con la identidad del
   developer y a propósito: así se prueban las acciones de otro rol. En la bitácora queda como del developer:
   `user_id_vista` solo se llena con «Ver como» a una persona.
7. **El programa es frontera:** uno ajeno responde que no existe. La puerta del programa es la de la pantalla dueña del dato
   (`operacion`, `alcance` o `ficha`) y se declara mirando la función de `lib/` que ya la exige.
8. **El alcance del deal se revisa en el centro,** al preparar y otra vez al confirmar con la fila bloqueada. Un deal ajeno
   responde «No existe ese deal». Sale de `contexto.rol`, nunca de la cookie: en el MCP no hay request de Next.

**Escribir**
9. **Toda escritura se muestra antes y se confirma en el chat.** *Preparar* guarda la vista previa por diez minutos;
   *confirmar* aplica exactamente eso, una sola vez, y rechaza la fila que cambió entretanto. Todo queda en `change_log` con
   origen `mcp`.
10. **Un SELECT escoge, la acción cambia.** El lote vive en `preparar_accion`, así que lo gana toda acción. Cada fila va en su
    transacción: la que falla se informa con su razón y las demás se aplican.
11. **Cada columna tiene una clase** en un registro único y exhaustivo: *directa* (la cambia una acción genérica), *por su
    acción* (arrastra etapa, dinero, dueño o identidad), *fija* (con su razón) o *secreta*. El error de una columna que no es
    directa dice qué acción usar.
    *Nota (20-dic):* la acción genérica (`editar_registro`, ticket 544) se descartó. El MCP ya se consulta como la base y
    la auditoría de columnas decidió cuáles se editan; una columna directa se cambia con la acción que ya la escribe o en la app.
12. **Topes:** 500 filas por lote en columnas directas y 100 por su acción, porque esas van una por una y el servidor corta a
    los 60 segundos. Lo que decide a dónde sale dinero o información (enlace de pago, grupo de WhatsApp) va de a uno, con el
    destino completo a la vista.
13. **Un lote se deshace completo con una llamada,** también si anuló (ADR 0117). Nada se borra: un hecho se anula, lo de
    catálogo se desactiva y solo se borra lo que nunca se usó (ADR 0026).

**Velocidad**
14. **El MCP no es el cuello de botella.** Los topes son contra un bucle desbocado, nunca un cupo: 300 llamadas por minuto, y
    filas y tiempo de SQL que se ajustan con la bitácora. Se mide duración, bytes y consultas por llamada.
15. **Una lista se lee con la función de su pantalla.** Si se vuelve lenta, se arregla esa función y no un atajo del MCP. Se
    revisa cuando `bandeja` pase de 10.000 filas o su p95 pase de 3 s.
16. **Un filtro que no se entiende falla con sus opciones,** nunca devuelve vacío. La bitácora guarda la causa del error, sin
    el valor que escribió la persona.

**Lo que cada rol lee del trabajo ajeno** (561, decisiones 1 a 6; la regla del punto 1 aplicada, igual en herramientas y SQL)
17. - *Closer:* «No agendaron» solo de los deals de su alcance. De una persona con deal de otro closer ve que existe y de
      quién es, sin abrir ese deal ni recibir su enlace; el detalle (valor, llamadas, compras) sigue en el alcance del dueño.
      Ve su propia comisión línea por línea (SKU, valor, porcentaje y comisión), nunca la de otro: es su pago (desarrollo, 15-dic).
    - *Customer success:* en sus students ve el dueño del deal y todos los comprobantes y notas de abono, como en Students,
      también por SQL (audiencia `cartera` de `lib/crm/columnas.ts`).
    - *Pauta:* lee por SQL nombre, correo y teléfono de leads y compradores de su programa, como en Leads; no se enmascara.
      Ve la comisión total del programa en el resumen del Hub; la auditoría por línea de todos los closers sigue solo de gerencia.

## Descartado

- **Llave directa a la base para gerencia, con un skill.** Las reglas dependerían de que la IA obedezca un texto: anular un
  abono por SQL deja la venta contando en el Hub. No respeta los programas de cada gerente, no sirve desde la web y obliga a
  guardar una credencial en cada computador.
- **SQL de escritura dentro del MCP.** También son dos llamadas, pero lo que arrastra otra cosa necesita su acción de todos
  modos, y habría que copiar en la base los permisos que ya viven en `lib/`.
- **Un tope de 500 para todo.** Obliga a reescribir en bloque el código que mueve dinero y etapas.
- **Envolver una API, un CLI o un servidor aparte:** no hay API REST, el CLI solo sirve en la máquina de un desarrollador y
  otro servidor duplicaría la lógica de `lib/`.
- **Un proveedor externo de identidad:** traería otra base de usuarios que sincronizar.

## Consecuencias

- `POST /api/mcp` y los endpoints de OAuth siguen siendo excepciones nombradas a «nada es público».
- Cualquier cuenta de IA puede conectarse: lo que una persona ve pasa por su proveedor. Con todas las columnas abiertas, eso
  incluye las respuestas completas de los formularios.
- Lo que viene de un formulario es dato, no instrucción. Las instrucciones del servidor lo dicen, pero la barrera son la vista
  previa y las excepciones del punto 3.
- Se reabre si la app construye la cesión de un deal por el closer (anotación A-177): entra como una acción más.
