---
id: 518
etapa: roles
serves: "pedido de customer success A (Customer Success) del 7-dic por WhatsApp · decisión de desarrollo del 7-dic · restricciones fuentes-de-verdad, moneda-visible, registros-anulados"
depends: [517]
status: done  # 7-dic: PR #174 (f1117d7f); recorrido local y en producción (CSV con BOM, 75 filas = 75 students)
---

# 518 · Botón «Descargar» en Students

## Por qué

Customer success A (Customer Success), 7-dic: lleva los students en un Excel que le facilita el trabajo y pidió que el CRM
lo llene o se vincule con él (nombre, correo, cédula). Escribir de vuelta a Sheets está prohibido: el CRM es la fuente
de deals y abonos y "nada se escribe de vuelta a la hoja" (`docs/agents/restricciones.md#fuentes-de-verdad`, ADR 0004).
Desarrollo le ofreció un botón para descargar los students cuando quiera y customer success A lo aceptó ("El botón").

## Qué se hace

1. **Ruta `app/(app)/p/[programa]/students/descargar.csv/route.ts`**, con el patrón de
   `app/(app)/p/[programa]/deals/descargar.csv/route.ts`: misma guarda que la página (`ROLES_QUE_VEN_STUDENTS`, por
   `requireRole` en el servidor), mismo programa y **los mismos filtros que la pantalla**: lee con
   `cargarDatosDeStudents` y los `searchParams` actuales, sin una segunda consulta propia (#definicion-unica).
2. **Una fila por línea vendida, igual que la tabla.** Columnas: nombre, correo, teléfono, cédula (517), SKU, cohorte,
   etapa, dueño, valor vendido, pagado y saldo **en USD con la moneda en el encabezado** (`valor_vendido_usd`…), fecha
   del primer abono, onboarding (fecha o vacío). Sin conversión a COP: el selector de moneda de la pantalla no aplica
   al archivo (#moneda-visible). Registros anulados fuera (#registros-anulados), como en la tabla.
3. **El botón** «Descargar» en la barra de Students, al lado de los filtros, como enlace a la ruta con la query actual.
   Lo ven todos los roles que ven Students.
4. Nombre del archivo: `students-<programa>-<AAAA-MM-DD de Bogotá>.csv`, UTF-8 con BOM para que Excel abra las tildes.

**Fuera:** sincronizar con Google Sheets o con el Excel de customer success A; exportar otras pantallas.

## Done cuando

- Con un filtro de SKU puesto en Students, el CSV trae exactamente las filas que muestra la tabla.
- Customer success A (CS) descarga y abre el archivo en Excel con tildes y cédulas bien; un rol que no ve Students recibe 403 en la
  ruta.
- Lint, typecheck y CI en verde.
