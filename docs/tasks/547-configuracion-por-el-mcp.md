---
id: 547
etapa: mcp
serves: "ADR 0119 punto 1: lo que gerencia configura en la app, también por el MCP"
depends: [543]
status: todo  # 10-dic: mapa aprobado por Mani
pedido_por: "Mani, 10-dic: la regla general del 538. Cambia la decisión del 532, que las dejó fuera por ser de una sola vez"
usuarios: "gerencia y developer; el closer, su propia cuenta de Calendly"
pantalla: "ninguna: el cambio se ve en Programa, Catálogos y Salud"
medida_de_uso: "`mcp_vistas_previas` por acción"
---

# 547 · La configuración del programa por el MCP

Son 33 funciones que hoy solo están en la app y 4 lecturas sin herramienta. Se entregan por tandas; cada una es un PR.

| Tanda | Funciones | Acciones |
|---|---|---|
| A · Lecturas | `probarIntegracion`, `probarFuente`, `eventosDeMembresia`, `cargarMasEntregas` | `estado_de_integraciones` y las entregas por SQL |
| B · Programa y fuentes | crear, activar y desactivar programa; crear, editar, activar, desactivar y marcar principal una fuente; plantilla del lead; reprocesar un envío | una por función |
| C · Reportes de WhatsApp | reporte del programa y cierre de ventas | `guardar_reporte`, `guardar_cierre_de_ventas` |
| D · Pagos | 11 funciones repartidas en tres pantallas | 7: crear, vincular y desvincular plataforma; crear, reemplazar, asignar SKU y desactivar un enlace |
| E · Meta | vincular, activar y desactivar cuenta; sincronizar; mandar prueba | una por función |
| F · Calendly | asignar cuenta (a otro y a uno mismo), evento, cuentas extra, reparto de turnos | 4 |

## Reglas
- Ninguna acción recibe ni devuelve un secreto: `guardarIntegracion`, `configurarMetaCapi`, `conectarCalendly` y los secretos de una
  fuente se quedan en la app. Al crear una fuente, la respuesta manda a la app a ver su secreto.
- El grupo de WhatsApp y el enlace de pago van de a uno, con el destino completo en la vista previa.
- `cobertura.ts` tiene cruzadas las razones de reprocesar un envío y del reparto de turnos: se corrigen al pasarlas a expuestas.

## Done cuando
- [ ] Las 33 funciones están `expuesta` en `cobertura.ts` y las 4 lecturas tienen su herramienta.
- [ ] Un gerente crea un programa inactivo con su fuente, sus SKU y su plataforma de pago sin abrir la app, salvo los secretos.
- [ ] Un test recorre las respuestas de estas acciones y no encuentra ningún secreto sembrado.
