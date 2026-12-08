---
id: 524
etapa: rendimiento
serves: "docs/estudio-rendimiento-y-conexion.md §13.4 (p95 con 30 peticiones) · contrato de rendimiento · Done del 438 que pasó aquí"
depends: [438]
status: en curso  # 8-dic: paso 1 (formateadores de fecha reutilizados) en el PR; falta medirlo sobre main y el paso 2
---

# 524 · Hub › Pauta responde en menos de 3 s con 30 peticiones a la vez

## Por qué
El 438 dejó Hub › Pauta en 299 consultas, pero su p95 con 30 peticiones concurrentes siguió en 11,5 a 13,8 s (meta 3 s).
Una sola tarda 0,4 s; con 30 a la vez esperan en el hilo principal del proceso. Ya no es la base, es CPU del render.
Mani decidió el 8-dic cerrar el 438 en consultas, que es su tema, y llevar el p95 a este ticket en dos pasos medidos.

## Qué midió el perfil (7-dic, sesión del 438)
Perfil de CPU por el inspector de Node de 5 renders de `/p/comunicarte-local/hub?seccion=pauta` (`next start`, `main`
d4e58eb2, base local). Hilo principal ocupado: 334 ms por render.

| Causa | ms por render | % |
|---|---:|---:|
| `new Intl.DateTimeFormat` en cada llamada: `hoyEnBogota` (`lib/format.ts`, por celda vía `fechaCorta`), `fechaDeInstanteEnBogota` (por envío, `lib/queries/atribucion-de-pauta.ts`) y `aIso` (`lib/dias-habiles.ts`, bucle de días de `coberturaDeDias`) | ~143 | 43 |
| drizzle arma el SQL y mapea filas | ~66 | 20 |
| V8, Node interno y GC | ~54 | 16 |
| Resto de la app (ROAS, emparejar, costo por agenda) | ~32 | 10 |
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

## Done cuando
- [x] Paso 1 en el código: ningún helper de `lib/format.ts` ni `aIso` construye un formateador por llamada.
- [ ] Paso 1 medido sobre `main` con el método del estudio §13.4 (esperado ~5,7 s con 30).
- [ ] Paso 2: la evidencia de la tabla semanal se lee al abrir la celda; las cifras y la lista de cada celda son las
      mismas que antes (comparadas una vez en la sesión, modo rápido del 14-nov).
- [ ] p95 de `/p/[programa]/hub?seccion=pauta` y `/hub?seccion=pauta` con 30 peticiones ≤ 3 s, medido sobre `main`.
- [ ] Typecheck, lint, build y CI verdes; tracker y `status:` iguales.
