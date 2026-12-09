import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SemaforoDelPrograma } from "@/components/semaforo/semaforo-del-programa";
import { cargarDatosDeLaPantallaDelHub } from "@/lib/hub-programa/cargar-datos-de-pauta";
import { semaforoDelPrograma } from "@/lib/semaforo/semaforo";

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/semaforo/semaforo", () => ({ semaforoDelPrograma: vi.fn() }));
// Lo demás que lee la vista Resultados no es lo que se prueba aquí: cada lectura se simula vacía.
vi.mock("@/lib/hub-programa/cargar-datos", () => ({ cargarDatosDelHubDelPrograma: vi.fn() }));
vi.mock("@/lib/pauta/pauta-semanal-del-corte", () => ({
  cargarPautaSemanalDelCorte: vi.fn(async () => ({ paso: "semana", columnas: [], filas: [], dias: [] })),
}));
vi.mock("@/lib/metas/cumplimiento-de-cohorte", () => ({ leerCumplimientoDeCohorte: vi.fn(async () => ({})) }));
vi.mock("@/lib/catalogo/objetivos", () => ({ objetivosDeCohortes: vi.fn(async () => []) }));
vi.mock("@/lib/queries/vista-dashboard", () => ({
  cohorteDeLaPauta: (contexto: { filtroDeCohorte: { cohorteId: string | null } }) => contexto.filtroDeCohorte.cohorteId,
}));

describe("cortes sin detalle de hoy", () => {
  it.each(["conjunto", "anuncio"] as const)("%s explica la ausencia sin consultar el semáforo", async (nivel) => {
    const corte = { nivel, id: "meta", uuid: crypto.randomUUID(), nombre: "Objeto", etiqueta: "Objeto" };
    const rango = { desde: "2026-11-01", hasta: "2026-11-30" };
    const base = {
      seccion: "pauta", vista: "resultados", ahora: new Date("2026-11-15T12:00:00-05:00"),
      ultimaSincronizacion: null, roas: {}, objetivosDeLaCohorte: [], proyeccion: {},
    };
    const datos = await cargarDatosDeLaPantallaDelHub({} as never, {
      programa: { id: crypto.randomUUID(), slug: "programa", nombre: "Programa" },
      busqueda: {}, seccion: "pauta", hoy: "2026-11-15", origen: "/p/programa/hub?seccion=pauta", corte,
      contexto: { seleccion: { rango }, periodo: { a: rango, b: null }, filtroDeCohorte: { cohorteId: null, elegida: null } },
    } as never, base as never);
    if (datos.seccion !== "pauta" || datos.vista !== "resultados") throw new Error("Se esperaba Pauta › Resultados");

    expect(semaforoDelPrograma).not.toHaveBeenCalled();
    expect(datos.pantalla.semaforo).toBeNull();
    const html = renderToStaticMarkup(createElement("div", null, SemaforoDelPrograma({ datos: datos.pantalla.semaforo, corte })));
    expect(html).toContain("No disponible para este corte: el detalle de hoy se guarda por campaña");
  });
});
