---
id: 524
etapa: rendimiento
serves: "docs/estudio-rendimiento-y-conexion.md §13.4 (p95 con 30 peticiones) · contrato de rendimiento · Done del 438 que pasó aquí"
depends: [438]
status: done  # 8-dic: p95 con 30 sobre main 3667aa1d de 2,4 a 2,6 s en las dos rutas de Pauta (meta 3 s); paso 1 en #201, paso 2 en #202
---

# 524 · Hub › Pauta responde en menos de 3 s con 30 peticiones a la vez

## Por qué
El 438 dejó Hub › Pauta en 299 consultas, pero su p95 con 30 peticiones concurrentes siguió en 11,5 a 13,8 s (meta 3 s).
Una sola tarda 0,4 s; con 30 a la vez esperan en el hilo principal del proceso. Ya no es la base, es CPU del render.
Desarrollo decidió el 8-dic cerrar el 438 en consultas, que es su tema, y llevar el p95 a este ticket en dos pasos medidos.

## Qué midió el perfil (7-dic, sesión del 438)
Perfil de CPU por el inspector de Node de 5 renders de `/p/comunicarte-local/hub?seccion=pauta` (`next start`, `main`
d4e58eb2, base local). Hilo principal ocupado: 334 ms por render.

| Causa | ms por render | % |
|---|---:|---:|
| `new Intl.DateTimeFormat` en cada llamada: `hoyEnBogota` (`lib/format.ts`, por celda vía `fechaCorta`), `fechaDeInstanteEnBogota` (por envío, `lib/queries/atribucion-de-pauta.ts`) y `aIso` (`lib/dias-habiles.ts`, bucle de días de `coberturaDeDias`) | [n] | [n] |
| drizzle arma el SQL y mapea filas | ~66 | 20 |
| V8, Node interno y GC | ~54 | 16 |
| Resto de la app (ROAS, emparejar, costo por agenda) | [n] | [n] |
| Serialización RSC y render de React | 16 | 5 |

El HTML de 1,6 MB no es la evidencia (sin ella baja 4 %): son las ~526 celdas con sus props. Pesa en la red y en el
navegador, no en el p95 del servidor.

Experimentos locales sin commit, mismo método (p95 por rango más cercano, tres rondas de 30):

| Variante | Una sola | Hilo por render | p95 con 30 |
|---|---:|---:|---|
| `main` | 0,40 s | 334 ms | 11,2 · 10,4 · 11,1 s |
| Formateadores reutilizados | 0,22 s | 161 ms | 5,7 · 5,7 · 5,7 s |
| Evidencia fuera del render | 0,26 s | 262 ms | 8,3 · 7,9 · 7,7 s |
| Las dos | 0,12 s | 95 ms | 2,5 · 2,4 · 2,2 s |

## Qué
1. **Paso 1 · formateadores de fecha reutilizados.** Los helpers centrales de fecha crean su `Intl.DateTimeFormat` una
   vez por proceso, como ya hacía `partesEnBogota` (`lib/dias-habiles.ts`). Se cambian todos los de `lib/format.ts`
   (`hoyEnBogota`, `fechaDeInstanteEnBogota`, `fechaHoraEnBogota`, `horaEnBogota`) y `aIso` de `lib/dias-habiles.ts`,
   no solo los tres del perfil: son las dos implementaciones centrales de fechas y una sola regla para el archivo evita
   el siguiente punto caliente (`fechaHoraEnBogota` se llama por fila en las listas). Misma salida.
   Fuera de alcance: los `new Intl.DateTimeFormat` por llamada de `lib/queries/kanban.ts`, `lib/queries/ultima-actividad.ts`,
   `lib/semaforo/semaforo.ts`, `lib/salud/cierre.ts`, `lib/reporte-whatsapp/mensaje.ts`, `lib/calendly/escritura.ts` y
   dos componentes; ningún perfil los mostró calientes. Si uno lo muestra, mismo arreglo.
2. **Paso 2 · la evidencia de una celda se lee al abrirla.** `TablaSemanalDePauta` deja de armar con la página la lista
   de evidencia de cada celda (`listaDelRango` por métrica y columna, ~234 consultas); la celda la pide cuando se abre.
   Cambia cuándo se lee, no qué se muestra. La lectura nueva respeta el rol en el servidor y los ids opacos.

## Paso 2: cómo quedó (8-dic)
- La celda pide su evidencia al abrir el panel: `EvidenciaAlAbrir` (`components/pauta/evidencia-al-abrir.tsx`) vive dentro
  del `SheetContent` de la `Cifra`, que no monta su contenido cerrado (`DialogPortal` sin `keepMounted`,
  `components/ui/sheet.tsx`). Cargar la tabla no dispara ninguna lectura de evidencia.
- La lectura es `leerEvidenciaDeCeldaSemanal` (`lib/pauta/lista-de-celda-semanal.ts`): el mismo `listaDelRango` que
  vivía en la tabla, movido sin cambios (`leerEvidencia` con área paid y el corte, el mismo enlace, las mismas cinco filas),
  y la evidencia la arma `evidenciaDeLista` (`lib/metricas/cifra.ts`), la función que ya usaba `armarCifra`, ahora
  exportada. Vigencia y `dealEnCiclo` no cambian: siguen en `listaDeMetrica`, que no se tocó.
- **Server action, no route handler.** Es una lectura de pantalla con la sesión de quien mira, no un contrato de máquina:
  las lecturas bajo demanda del Hub ya son server actions (`acciones-graficas.ts#detalleDePuntoAccion`) y los route
  handlers del Hub descargan archivos (`pauta-semanal.csv`, `lista.csv`). La entrada viaja en el cuerpo del POST, así que
  ni slug, ni cohorte, ni corte, ni fechas quedan en una URL o en un log de acceso (restricciones.md#ids-opacos), y Next
  rechaza la llamada desde otro origen. Lo que se pierde (caché del navegador, acciones en serie por cliente) no importa
  para una celda que se abre a mano.
- **Guardas** (`app/(app)/p/[programa]/hub/acciones-tabla-semanal.ts`), todas en el servidor y con funciones centrales:
  entrada con zod (la clave solo puede ser una fila con evidencia; cohorte y corte son uuid); `requireSessionDeLectura`
  y `rolDeVista` (respeta «ver como»; la acción está en `ACCIONES_DE_SOLO_LECTURA`); `veTableroDelPrograma` y
  `capacidadParaMetrica` (la misma reja con la que la página arma `listasQueAbre`); `programaVisiblePorSlug` (alcance,
  programa como frontera); el corte se resuelve contra las opciones del programa y la cohorte tiene que ser del programa.
  Cualquier otra cosa responde `AuthorizationError`. Registrada en `lib/mcp/cobertura.ts` como lectura (`consultar_metrica`).

## Medición (8-dic)
Método del perfil: `next start` local, base `retia_438` (copia de local con 0171 a 0173), sesión de developer, una petición
sola tras calentar y luego tres rondas de 30 concurrentes; p95 por rango más cercano. Mismo equipo para las dos filas.

| Código | Ruta | Una sola | p95 con 30 (3 rondas) | HTML |
|---|---|---:|---|---:|
| `main` 138a5892 (paso 1) | `/p/comunicarte-local/hub?seccion=pauta` | 0,26 s | 5,97 · 5,79 · 5,69 s | 1.603 KB |
| `main` 138a5892 (paso 1) | `/hub?seccion=pauta` | 0,24 s | 5,78 · 5,69 · 5,84 s | 1.425 KB |
| Rama del paso 2 (pasos 1 y 2) | `/p/comunicarte-local/hub?seccion=pauta` | 0,15 s | 2,59 · 2,51 · 2,31 s | 1.595 KB |
| Rama del paso 2 (pasos 1 y 2) | `/hub?seccion=pauta` | 0,12 s | 2,45 · 2,53 · 2,42 s | 1.421 KB |
| **`main` 3667aa1d (pasos 1 y 2, final)** | `/p/comunicarte-local/hub?seccion=pauta` | 0,16 s | **2,62 · 2,51 · 2,43 s** | 1.595 KB |
| **`main` 3667aa1d (pasos 1 y 2, final)** | `/hub?seccion=pauta` | 0,13 s | **2,56 · 2,47 · 2,33 s** | 1.421 KB |

El HTML casi no cambia (los 5 KB por celda de antes se vuelven la entrada de la lectura); la ganancia es CPU del render.

**Comparación (modo rápido del 14-nov).** Un script recorrió [n] celdas (Comunicarte y Tactical, todas las cohortes y
la última, sin corte, canal y campaña, por semana y por día) y armó la evidencia de cada una con el código de `main`
138a5892 (el `listaDelRango` de la tabla y `armarCifra`) y con `leerEvidenciaDeCeldaSemanal` de la rama: 0 diferencias
(256 con filas y [n] vacías). En el navegador, abrir una celda manda una sola llamada con ids opacos, fechas y la ruta, y
muestra las mismas filas y el mismo «Ver las N …» que la celda; cargar la tabla no manda ninguna.

**Acción mordida** (convenciones.md, forjar la petición con el `Next-Action` capturado): cohorte de otro programa,
corte de otro programa, programa inexistente y vista de closer responden 403; una fila sin lista, error de validación.
La misma entrada legítima responde 200 antes y después. El recorrido encontró y arregló un bug: el id del corte por
canal es `paid`, no un uuid, y el primer zod lo rechazaba.

## Done cuando
- [x] Paso 1 en el código: ningún helper de `lib/format.ts` ni `aIso` construye un formateador por llamada.
- [x] Paso 1 medido sobre `main` con el método del estudio §13.4 (esperado ~5,7 s con 30): 5,7 a 6,0 s en las dos rutas.
- [x] Paso 2: la evidencia de la tabla semanal se lee al abrir la celda; las cifras y la lista de cada celda son las
      mismas que antes (comparadas una vez en la sesión, modo rápido del 14-nov): [n] celdas, 0 diferencias.
- [x] p95 de `/p/[programa]/hub?seccion=pauta` y `/hub?seccion=pauta` con 30 peticiones ≤ 3 s, medido sobre `main`
      3667aa1d: 2,62 · 2,51 · 2,43 s y 2,56 · 2,47 · 2,33 s.
- [x] Typecheck, lint, build y CI verdes (#202: 11 de 11; revisión adversarial de Codex sin hallazgos); tracker y
      `status:` iguales.
