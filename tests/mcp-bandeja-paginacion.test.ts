import { describe, expect, it } from "vitest";
import { FILAS_DE_VISTA_GENERAL_DE_BANDEJA, paginarSalidaDeBandeja, SECCIONES_DE_BANDEJA } from "@/lib/mcp/salidas/operacion";
import { TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";

type Completa = Parameters<typeof paginarSalidaDeBandeja>[0];

/** Salida con `n` filas en `atencion` y vacía en el resto; solo importa el largo de cada lista. */
function conAtencion(n: number): Completa {
  const vacia = Object.fromEntries(SECCIONES_DE_BANDEJA.map((s) => [s, []]));
  return { ...vacia, programa: { nombre: "P", slug: "p" }, pendientes_por_closer: [{ closer: "C", cantidad: 3 }], atencion: Array.from({ length: n }, (_, i) => ({ i })) } as unknown as Completa;
}

const VISTA = FILAS_DE_VISTA_GENERAL_DE_BANDEJA;

describe("386: paginarSalidaDeBandeja corta la bandeja del MCP (antes devolvía 1,17 M de caracteres)", () => {
  it.each([[0, 0, false], [VISTA, VISTA, false], [VISTA + 1, VISTA, true]])("vista general con %i filas devuelve %i y hay_siguiente %s", (n, devueltas, hay) => {
    const r = paginarSalidaDeBandeja(conAtencion(n), undefined, 1, TAMANO_PAGINA, VISTA);
    expect(r.atencion).toHaveLength(devueltas);
    expect(r.paginacion).toMatchObject({ seccion: null, pagina: 1, totales: { atencion: n }, hay_siguiente: { atencion: hay } });
    expect(r.pendientes_por_closer).toHaveLength(1);
  });

  it("con seccion: una página llena cabe sin siguiente; una fila más deja una segunda página con 1 fila", () => {
    const exacta = paginarSalidaDeBandeja(conAtencion(TAMANO_PAGINA), "atencion", 1, TAMANO_PAGINA, VISTA);
    expect(exacta.atencion).toHaveLength(TAMANO_PAGINA);
    expect(exacta.paginacion.hay_siguiente.atencion).toBe(false);

    const completa = conAtencion(TAMANO_PAGINA + 1);
    const primera = paginarSalidaDeBandeja(completa, "atencion", 1, TAMANO_PAGINA, VISTA);
    expect(primera.paginacion.hay_siguiente.atencion).toBe(true);
    const segunda = paginarSalidaDeBandeja(completa, "atencion", 2, TAMANO_PAGINA, VISTA);
    expect(segunda.atencion).toEqual(completa.atencion.slice(TAMANO_PAGINA));
    expect(segunda.paginacion).toMatchObject({ seccion: "atencion", pagina: 2, totales: { atencion: TAMANO_PAGINA + 1 }, hay_siguiente: { atencion: false } });
    expect(segunda.formularios_abandonados).toEqual([]);
  });

  it("una página fuera de rango devuelve lista vacía, sin siguiente y con los totales correctos", () => {
    const r = paginarSalidaDeBandeja(conAtencion(TAMANO_PAGINA + 1), "atencion", 9, TAMANO_PAGINA, VISTA);
    expect(r.atencion).toEqual([]);
    expect(r.paginacion).toMatchObject({ pagina: 9, totales: { atencion: TAMANO_PAGINA + 1 }, hay_siguiente: { atencion: false } });
  });
});
