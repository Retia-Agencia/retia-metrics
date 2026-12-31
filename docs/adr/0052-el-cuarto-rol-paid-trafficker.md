# 0052 — El cuarto rol: Paid Trafficker, y su pregunta `manejaPauta` (enmendado el 12-nov: el archivo de la historia del lead lleva contacto y monto)

**Fecha:** 2026-09-24 · **Reescrito:** 2026-09-27 (referencias al dia) · **Estado:** aceptado (desarrollo: entra en el builder v1) · **Implementación:**
ticket 102 · **Aplica:** ADR 0025 (las preguntas de rol viven en un solo lugar), ADR 0051 (el CRM genera los
links), ADR 0048 (alcance por membresía)

## El problema

El link generado por el CRM (ADR 0051) tiene dos límites: el árbol de campañas del CRM puede divergir
del de Meta, y una campaña creada en Meta sin pasar por el CRM sale sin UTM correcto. Los dos se cierran
cuando los paid traffickers crean sus campañas dentro del CRM. Desarrollo decidió el 24-sep que el rol entra en la primera versión del builder.

Un paid trafficker no cumple ninguna de las tres preguntas que existen hoy en `lib/auth/roles.ts`: no
tiene acceso total, no administra el CRM y no trabaja leads.

## Decidimos

**1. Un rol nuevo, `paid_trafficker`, y una cuarta pregunta, `manejaPauta`**, en `lib/auth/roles.ts` y
en ningún otro lado (ADR 0025). **Nunca se escribe `rol === "paid_trafficker"` a mano.**

**2. Qué puede:** crear y editar campañas de **sus programas** (por membresía, ADR 0048), generar sus
links y cargar el gasto de sus campañas. Nada más: no ve deals, llamadas ni abonos, y no administra.

**3. Quién más cumple `manejaPauta`:** el gerente y el developer (administrar incluye la pauta). El
closer no.

**4. 🔴 Qué ve del Dashboard** queda abierto para Gerencia: la propuesta es la parte de pauta de sus
programas (gasto, registros, agendas, CPL, costo por agenda), sin caja ni comparativo entre closers.

## Consecuencias

- El `pgEnum` de roles gana un valor: una migración (la genera y aplica la sesión principal).
- `tests/roles.test.ts` y la matriz de guardas ganan la cuarta pregunta, mordida en los dos sentidos.
- La vista `todo` del developer sigue siendo superset de todas (ticket 032).

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Darle rol de gerente | Vería caja, closers y usuarios, y podría administrar |
| Que las campañas las cargue siempre un gerente | Deja abiertos los dos límites del link generado |
| Preguntar `rol === "paid_trafficker"` donde haga falta | Es el bug que el ADR 0025 existe para evitar |

---

## Enmienda 2026-09-29 (ADR 0062, reunión con Pauta; desarrollo)

- **Punto 2:** el gasto de Meta entra por la API; el trafficker solo carga a mano el de otras plataformas.
- **Punto 4, cerrado:** ve el Dashboard de sus programas **menos el comparativo entre closers y la
  comisión**. Sí ve ventas contratadas y caja, porque ROAS y ad profit las necesitan. Sigue sin ver deals,
  llamadas ni abonos sueltos.

## Enmienda 2026-10-05 (desarrollo B, ticket 102)

- **Punto 2, alcance:** el paid trafficker ve **todos los programas activos**, no los de su membresía. Las membresías
  son del equipo que trabaja leads (`agregarMembresia` las exige, y `miembros_programa` alimenta dueños, Calendly y el
  comparativo); darle una lo haría aparecer como closer. Pauta (pauta A, pauta B, media B) lleva todos los programas.
  Vive en `programasVisibles` (`lib/auth/alcance.ts`): `esAdministrador(rol) || manejaPauta(rol)`.
- **Punto 4, cómo se construyó:** la quinta pregunta, `veEquipoComercial` en `lib/auth/roles.ts`, decide qué del
  Dashboard es del equipo comercial. Sin ella no se pintan el comparativo entre closers, la comisión, los abiertos por
  owner ni el filtro de closer (el de la URL se ignora), y cada cifra llega **sin su lista** (`sinListas`, proyectado en
  el servidor: el desglose por closer no viaja al navegador). La lista de una cifra, "todos los programas", Metas y las
  tabs de deals, leads y llamadas lo redirigen por su guarda. Sigue viendo contratado, caja, metas y la pestaña Pauta.

## Enmienda 2026-10-29 (ticket 350; desarrollo)

Detrás de cada cifra de Pauta, el paid trafficker puede ver el **lead: nombre y etapa**. La capacidad vive en
`veLeadsDePauta` y coincide con `veTableroDelPrograma`. La proyección anula closer, clave de closer, deal, monto y
última actividad salvo para quien también cumple `veEquipoComercial`; en ese caso conserva la vista comercial y sus
enlaces. Deals, llamadas y abonos sueltos siguen fuera de su alcance, y una escalera sin filtro de origen continúa
reservada a quien administra.

## Enmienda 2026-11-12 (ticket 424; desarrollo)

**El archivo de la historia del lead sí lleva contacto y monto.** La lista de una cifra que el paid trafficker abre
(Pauta y Origen) se descarga en dos archivos, uno por lead y otro por evento. Ahí, y solo ahí, el paid trafficker
recibe **nombre, correo, teléfono y el monto** de la venta y de cada abono, sin enlaces al CRM. Desarrollo, textual: *«poco ton
de links del CRM que nadie va a abrir es solamente fricción»*; Paid Media necesita la compra para cruzarla con la
campaña. Lo que no cambia: el archivo **nunca** lleva closer ni deal para quien no cumple `veEquipoComercial`, la
pantalla de la lista conserva la proyección de la enmienda del 29-oct, y deals, llamadas y abonos sueltos siguen fuera
de su alcance. La proyección del archivo vive en `lib/hub/csv-historia.ts` y la ruta en `hub/lista.csv`.

## Enmienda 2026-11-20 (ticket 458; desarrollo)

Pauta abre las cuatro listas del embudo comercial (`embudo_comercial_*`) con la capacidad del tablero y la proyección de
persona (sin closer, deal ni monto), y el Hub conserva solo esos detalles para quien ve el tablero. El detalle vive en
el [ADR 0138](./0138-pauta-abre-las-listas-del-embudo-comercial.md).
