---
id: 569
etapa: roles
serves: "restricciones programa-como-frontera, dato-en-su-objeto, rol-en-servidor · ADR 0085 (archivos en Storage)"
depends: [517]
status: done  # 25-dic: la subida real y su copia en Drive, vistas en producción
pedido_por: "customer success A (Customer Success), 15-dic por WhatsApp: «los RUT donde se están subiendo?», «El rut en pdf». Desarrollo, 15-dic: que puedan añadir notas o archivos asociados a un lead, la cantidad que necesiten"
usuarios: "customer success, los closers en sus deals, gerencia y developer"
pantalla: "Lead (su ficha) y Deal (junto a los datos de la persona)"
medida_de_uso: "select count(*), count(distinct lead_id), count(archivo_id) from lead_anexos where anulado_en is null"
---

# 569 · Archivos y notas de la persona: el RUT se guarda en el CRM

Algunos estudiantes mandan el RUT y hoy no hay dónde guardarlo: el almacén solo recibía comprobantes de abonos y la persona no
tenía notas propias (las que existen son del deal, la llamada o el abono).

## Qué queda

- Tarjeta «Archivos y notas» en la ficha de la persona y en la del deal: notas y archivos (PDF, JPG, PNG o WebP, 5 MB cada uno),
  sin tope de cantidad, con quién los agregó y cuándo.
- Agrega y quita quien puede escribir la cédula (`escribeEnLaPersona`); los ve quien abre la ficha.
- Quitar no borra: la fila queda anulada con su autor, deja de verse y el archivo deja de abrirse.
- El respaldo diario los copia a Drive en la carpeta «Archivos de personas» de cada programa.
- El asistente los lee en la ficha de la persona; no sube, escribe ni quita.

**Fuera:** tipos de documento (RUT, contrato) y exigir el RUT en algún paso. Word y Excel: nadie los pidió.

## Done cuando

- [x] Customer Success sube un RUT en PDF y una nota, los ve con su nombre y los abre; un closer ajeno no puede agregar.
- [x] Varios archivos de una vez; uno que no sirve dice cuál es y no frena a los demás.
- [x] Migraciones 0193 y 0194 aplicadas en producción (15-dic).
- [x] Una subida real hecha por customer success A, y su copia en Drive. *(PDF del 15-dic con copia en Drive; `lead_anexos` y `archivos`, leído en
      producción el 25-dic.)*
