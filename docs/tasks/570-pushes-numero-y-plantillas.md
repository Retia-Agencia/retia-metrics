---
id: 570
etapa: avisos
serves: "docs/pushes/plan.md · restricciones instancias-y-tipos, secretos, programa-como-frontera"
depends: []
status: en curso  # 24-dic: partes 1 a 3 construidas en los PR 397, 399 y 401, en pausa; falta probar con Kapso (ver el handoff)
pedido_por: "Mani, 15-dic: «que desde el CRM gerencia pueda crear y modificar pushes […] de esta manera no están hardcoded y no dependen del developer». Que los pushes le lleguen directo al lead desde el número oficial y se configuren y vigilen en el CRM. Problema: el closer los reenvía a mano y nadie sabe si salieron"
usuarios: "gerencia y developer; los closers no configuran"
pantalla: "Programa, pestaña «Pushes»"
medida_de_uso: "select count(*) from push_plantillas where created_at > now() - interval '30 days'"
---

# 570 · Conectar el número y armar los pushes desde el CRM

Plan: [`docs/pushes/plan.md`](../pushes/plan.md), sección «Qué es un push».

## Qué queda

- Kapso entra al registro de integraciones (`lib/integraciones/registro.ts`): una llave cifrada y el número que usa cada programa.
- Tarjeta **Número**: conectado o no, a qué Meta pertenece, calidad, límite y si un problema de pago o de nombre lo bloquea, en
  palabras. Sale de la [revisión de salud](https://docs.kapso.ai/api/platform/v1/phone-numbers/check-phone-health) de Kapso.
- Lista de **pushes** del programa, con crear, duplicar, editar, prender y apagar. Formulario en tres pasos: cuándo y a quién, mensaje
  (texto, archivo, botones) y vista previa como se ve en WhatsApp.
- Guardar un mensaje crea una versión y la manda a aprobación; la vigente sigue hasta que aprueben la nueva. Cambiar hora o filtros no
  pasa por Meta. Se ve el estado, la razón si rechazó y si Meta lo pasó a marketing.
- Archivos: `lib/archivos/reglas.ts` admite MP4 de hasta 16 MB solo para pushes; los demás topes no cambian. El error dice el peso
  que tiene y el que debe tener.
- Tablas `pushes` (momento, filtros, freno, prendido) y `push_plantillas` (sus versiones), por el molde del catálogo y con rastro.
  Un push que ya envió se apaga, no se borra.
- Lectura en el MCP, `docs/mcp.md` y la guía de gerencia.

## Tests

- Falla si una versión sin aprobar reemplaza a la vigente, o si cambiar la hora manda la plantilla a revisión.
- Falla si un push usa el número o la plantilla de otro programa.
- Falla si se guarda un momento sin sentido (filtro por resultado en un push de antes de la cita).
- Falla si se acepta un archivo que WhatsApp rechaza.

**Fuera:** enviar y la cita de ejemplo (571). Momentos o datos del texto fuera de la lista cerrada.

## Done cuando

- [ ] Gerencia crea un push con video y otro sin archivo, y Meta aprueba los dos.
- [ ] Cambia un texto y ve «en revisión» sin que se detenga el vigente.
- [ ] Un closer no puede abrir ni escribir esta configuración.
