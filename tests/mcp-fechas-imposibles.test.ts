import { describe, expect, it } from "vitest";
import { ErrorDeApp } from "@/lib/errors";
import { esquemaCompletar } from "@/lib/deals/llamadas";
import { anotarMcp } from "@/lib/mcp/acciones/anotar";
import { completarAgendadaMcp } from "@/lib/mcp/acciones/completar-agendada";
import { editarAcuerdoDePagoMcp } from "@/lib/mcp/acciones/editar-acuerdo-de-pago";
import { moverEtapaMcp } from "@/lib/mcp/acciones/mover-etapa";
import { registrarAbonoMcp } from "@/lib/mcp/acciones/registrar-abono";
import { camposDeHora } from "@/lib/mcp/acciones/agenda";
import { consultarHechosMcp } from "@/lib/mcp/herramientas/hechos";
import { busquedaDePeriodoMcp, MAXIMO_DE_DIAS_DE_UN_RANGO_MCP, revisarFechasDeFiltroMcp } from "@/lib/mcp/herramientas/periodo";

const custom = (desde: string, hasta: string) => ({ periodo: "custom", desde, hasta });
const causaDe = (f: () => unknown) => {
  try { f(); } catch (error) { return error instanceof ErrorDeApp ? error.causa : "no_es_ErrorDeApp"; }
  return "no_fallo";
};

describe("fechas imposibles del MCP fallan con su causa (554)", () => {
  // Falla si una fecha imposible vuelve a caer a «hoy» y responde ceros como si fueran el periodo pedido.
  it.each(["2026-02-30", "2026-13-01", "0000-01-01"])("un periodo custom con %s se rechaza", (malo) => {
    expect(causaDe(() => busquedaDePeriodoMcp(custom(malo, "2026-03-05")))).toBe("fecha_imposible");
    expect(causaDe(() => busquedaDePeriodoMcp(custom("2026-03-01", malo)))).toBe("fecha_imposible");
  });

  // Falla si un rango invertido se acepta y la consulta devuelve ceros en vez de decir que está al revés.
  it("un rango invertido se rechaza", () => {
    expect(causaDe(() => busquedaDePeriodoMcp(custom("2026-05-01", "2026-04-01")))).toBe("rango_invertido");
  });

  // Falla si desaparece el tope: 1900 a 2999 tardaba más de 40 s en el Hub y terminaba en error interno.
  it("un rango más largo que el tope se rechaza y uno justo en el tope pasa", () => {
    expect(causaDe(() => busquedaDePeriodoMcp(custom("1900-01-01", "2999-12-31")))).toBe("rango_muy_largo");
    expect(MAXIMO_DE_DIAS_DE_UN_RANGO_MCP).toBe(3660);
    expect(busquedaDePeriodoMcp(custom("2017-01-01", "2026-12-13"))).toMatchObject({ a_desde: "2017-01-01", a_hasta: "2026-12-13" });
    expect(causaDe(() => busquedaDePeriodoMcp(custom("2016-12-13", "2026-12-13")))).toBe("no_fallo");
    expect(causaDe(() => busquedaDePeriodoMcp(custom("2016-01-01", "2026-12-13")))).toBe("rango_muy_largo");
  });

  // Falla si los filtros a_desde/a_hasta de Leads y del tablero vuelven a caer a «hoy» en silencio.
  it("los filtros a_desde y a_hasta se revisan igual y van juntos", () => {
    expect(causaDe(() => revisarFechasDeFiltroMcp("2026-02-30", "2026-03-05"))).toBe("fecha_imposible");
    expect(causaDe(() => revisarFechasDeFiltroMcp("2026-05-01", "2026-04-01"))).toBe("rango_invertido");
    expect(causaDe(() => revisarFechasDeFiltroMcp("2026-05-01", undefined))).toBe("periodo_custom_sin_fechas");
    expect(causaDe(() => revisarFechasDeFiltroMcp(undefined, "2026-05-01"))).toBe("periodo_custom_sin_fechas");
    // El mensaje nombra el campo que la persona escribió.
    expect(() => revisarFechasDeFiltroMcp("2026-02-30", "2026-03-05")).toThrow("a_desde (2026-02-30)");
    expect(() => revisarFechasDeFiltroMcp("2026-05-01", "2026-04-01")).toThrow("a_desde (2026-05-01) es posterior a a_hasta");
    expect(causaDe(() => revisarFechasDeFiltroMcp(undefined, undefined))).toBe("no_fallo");
  });

  // Falla si un día imposible en filtros llega al SQL y responde «Error interno».
  it("consultar_hechos rechaza un día, semana o mes imposible en filtros", () => {
    const base = { programa: "x", hecho: "agenda", periodo: "hoy" };
    for (const dimension of ["dia", "semana", "mes"]) {
      expect(consultarHechosMcp.entrada.safeParse({ ...base, filtros: { [dimension]: ["2026-02-30"] } }).success).toBe(false);
    }
    expect(consultarHechosMcp.entrada.safeParse({ ...base, filtros: { dia: ["2026-02-28", null] } }).success).toBe(true);
  });

  // Falla si registrar_abono vuelve a dejar pasar un día imposible hasta preparar_accion (error interno).
  it("registrar_abono rechaza una fecha imposible y acepta una futura, igual que la ficha", () => {
    const base = { ...registrarAbonoMcp.ejemplo };
    expect(registrarAbonoMcp.argumentos.safeParse({ ...base, fecha: "2026-02-30" }).success).toBe(false);
    expect(registrarAbonoMcp.argumentos.safeParse({ ...base, fecha: "2999-01-01" }).success).toBe(true);
  });

  // Falla si otra acción vuelve a aceptar un día inexistente (completar_agendada lo corría a marzo; el acuerdo de pago daba error interno).
  it("las demás acciones con un día rechazan uno que no existe", () => {
    const malo = "2026-02-30";
    expect(completarAgendadaMcp.argumentos.safeParse({ ...completarAgendadaMcp.ejemplo, dia: malo }).success).toBe(false);
    expect(editarAcuerdoDePagoMcp.argumentos.safeParse({ deal_id: "11111111-1111-4111-8111-111111111111", fecha_limite_pago: malo }).success).toBe(false);
    expect(anotarMcp.argumentos.safeParse({ deal_id: "11111111-1111-4111-8111-111111111111", comentario: "x", proximo_contacto: malo }).success).toBe(false);
    expect(moverEtapaMcp.argumentos.safeParse({ movimientos: [{ deal_id: "11111111-1111-4111-8111-111111111111", a: "ganado_parcial", datos: { fecha_limite_pago: malo } }] }).success).toBe(false);
    expect(esquemaCompletar.safeParse({ callId: "11111111-1111-4111-8111-111111111111", dia: malo, hora: "10:00" }).success).toBe(false);
    expect(esquemaCompletar.safeParse({ callId: "11111111-1111-4111-8111-111111111111", dia: "2026-02-28", hora: "10:00" }).success).toBe(true);
  });

  // Falla si agendar_llamada vuelve a correr un 30 de febrero al 2 de marzo.
  it("agendar_llamada rechaza un día imposible", () => {
    expect(camposDeHora.dia.safeParse("2030-02-30").success).toBe(false);
    expect(camposDeHora.dia.safeParse("2030-02-28").success).toBe(true);
  });
});
