---
id: 515
etapa: hub
serves: "pedido de desarrollo del 6-dic durante el recorrido del 514 · restricciones programa-como-frontera y definición única"
depends: [514]
status: done
---

# 515 · Cohorte y SKU en «Más filtros» de `/hub`

## Por qué

Desarrollo, 6-dic: en `/hub`, «Más filtros» debe tener Cohorte y SKU. En la vista de todos los programas, una cohorte muestra
sus métricas agregadas entre programas (cualquier SKU de esa cohorte); en un programa, esa cohorte con todos sus SKUs.

## Qué se hace

1. **Cohorte en `/hub`:** Todas (por defecto, como hoy), Activa (la activa de cada programa) o un código (C1, C2…).
   Cada programa aplica su propia cohorte con ese código: los códigos se repiten entre programas pero son ventanas
   distintas, así que se empareja por código dentro de cada programa, nunca por id. Un programa sin esa cohorte (o sin
   activa) no suma y se dice cuáles quedaron fuera.
2. **SKU en `/hub`:** los nombres de SKU de los programas visibles; cada programa filtra su SKU con ese nombre.
3. La franja «Retia completa», la tabla por programa, el detalle, el enlace «Abrir el Hub de X» y la lista de cada
   total (`/hub/lista`) llevan los mismos filtros: la cifra y su lista cuadran.

## Done cuando

- Elegir C3 en `/hub` suma la C3 de cada programa que la tiene; la lista de un total muestra exactamente esas filas.
- Recorrido en claro, oscuro y 375 px como gerente y paid trafficker.
