# 0111: El cockpit se migra al CRM por estrangulamiento; el motor sigue en n8n

- **Estado:** aceptado · 28-oct-2026 (desarrollo, grill del plan de media).
- **Confirma:** ADR 0012, ADR 0029 (las filas de negocio entran por el molde), ADR 0043.

## Contexto

El cockpit (`../pipeline-creacion-contenido`) es otro sistema: su propia base Supabase (40+ migraciones, RLS
multi-tenant), un Next.js aparte y cinco workflows de n8n que corren solos (el motor de reels, con 43 corridas, y el
descubrimiento de referentes). Ya no sirve a 30X ni a EstadoX: solo lo usa Retia, y todo de media va al CRM.

## Decisión

1. **Se migran los datos y las pantallas; el motor se queda en n8n.** Los workflows siguen corriendo, pero leen y
   escriben **por una fachada del CRM** (rutas con secreto, molde de `/api/semaforo/*`): la configuración de cada
   corrida (hoy `run-plan`) y la escritura de candidatos. Un solo módulo del CRM habla con n8n.
2. **Por estrangulamiento, en este orden:** (a) el esquema en la base del CRM; (b) el traslado único de los datos
   vivos, una sola vez y con huella para deshacerlo, como la migración de las hojas; (c) la fachada y el repunte de
   n8n, con una corrida de prueba comparada contra la anterior; (d) las pantallas, una a una; (e) el apagado del
   cockpit, en solo lectura primero, cuando la última pantalla esté en el CRM.
3. **Qué se migra:** creadores (los clientes), referentes y su salud, candidatos, transcripciones, guiones limpios,
   colecciones, calificaciones y su aprendizaje. **Qué no:** lo multi-tenant (`usuarios_clientes`, RLS por cliente,
   30X y EstadoX), los workflows parqueados (LinkedIn, Substack) y los usuarios, que se crean en el CRM con su rol.
4. **El cliente del cockpit es el creador del CRM** (ADR 0110), con programa opcional.
5. **Las tablas del cockpit entran con los nombres del vocabulario del CRM** (`docs/overview.md` §11), no con los del
   cockpit; el traslado mapea.

## Por qué

El motor funciona y reescribirlo (36 + 22 nodos) es riesgo sin ganancia para media. Dejar las dos bases y solo mostrar
el cockpit en el CRM no permite la frontera de programa en el tipo ni cruzar referentes con piezas e insights.

## Consecuencias

- Hasta el apagado hay dos lugares con datos de contenido; la fachada hace que n8n escriba solo en el CRM desde el
  repunte, y el cockpit queda de solo lectura desde ese día.
- Los secretos de n8n (Apify, Supadata, Anthropic) siguen en n8n; el CRM solo guarda el de la fachada.

## Enmienda del 8-dic-2026 (grill de desarrollo)

- **Orden:** el punto 2 deja de ser «traslado → fachada → pantallas». Primero la parrilla de media (326, no depende
  del cockpit); después, cada pantalla viva del cockpit se porta y su bloque se traslada el día que sale. La fachada
  (323) espera a la pantalla que muestra los candidatos. Por qué: trasladar sin pantallas deja una copia vieja desde el
  primer día, porque media sigue escribiendo en el cockpit.
- **Secretos:** las llaves de Supadata, Anthropic y Apify que usa la pantalla de transcribir pasan a vivir en el CRM,
  como variables de entorno (`.env.local` y Vercel), cuando esa pantalla se porte. Reemplaza la última consecuencia.
  Los workflows de n8n conservan las suyas.
- Plan, cifras y preguntas abiertas: `docs/media/plan-parrilla-y-cockpit.md`.

## Enmienda del 24-dic-2026 (ADR 0164)

- El cockpit completo entra al módulo Media de la app de Retia, en la pantalla **Guiones** (desarrollo, 24-dic).
- El guion limpio deja de salir como un solo archivo de 40 o 50 reels: cada video tiene el suyo.
- La búsqueda de referentes recibe lo que no se grabó y por qué, para no volver a traerlo.
