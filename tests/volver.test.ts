import { describe, expect, it } from "vitest";
import {
  accionDeVolver,
  cierreDejaElHistorialIgual,
  destinoDeVolver,
  enlaceConVuelta,
  etiquetaDeOrigen,
  origenDeLaPagina,
  origenValido,
} from "@/lib/navegacion/volver";

const APP = "https://crm.retia.test";
const paso = (ruta: string) => ({ key: ruta, url: new URL(ruta, APP).href });

describe("accionDeVolver", () => {
  // Falla si «Volver» cae en lo que se abrió dentro de la misma pantalla, como el video de una colección.
  it("va a la última pantalla distinta, saltando los pasos de esta misma", () => {
    const pasos = ["/leads?q=ana", "/colecciones/1", "/colecciones/1?video=a"].map(paso);
    expect(accionDeVolver(pasos, `${APP}/colecciones/1`, "/colecciones")).toEqual({ tipo: "atras", key: "/leads?q=ana" });
  });

  it("usa el enlace si se llegó directo o si lo anterior es de otro sitio", () => {
    expect(accionDeVolver([paso("/colecciones/1?video=a")], `${APP}/colecciones/1`, "/colecciones")).toEqual({ tipo: "destino", href: "/colecciones" });
    expect(accionDeVolver([{ key: "x", url: "https://externo.test/" }], `${APP}/colecciones/1`, "/colecciones")).toEqual({ tipo: "destino", href: "/colecciones" });
  });
});

describe("cierreDejaElHistorialIgual", () => {
  // Falla si cerrar un video al que se llegó por enlace directo retrocede y saca a la persona de la colección.
  it("solo retrocede si el paso anterior es la pantalla sin la ficha", () => {
    const cerrado = "/colecciones/1";
    expect(cierreDejaElHistorialIgual([paso(cerrado)], `${APP}/colecciones/1?video=a`, cerrado)).toBe(true);
    expect(cierreDejaElHistorialIgual([paso("/colecciones")], `${APP}/colecciones/1?video=a`, cerrado)).toBe(false);
    expect(cierreDejaElHistorialIgual([], `${APP}/colecciones/1?video=a`, cerrado)).toBe(false);
  });
});

describe("origenValido", () => {
  it("acepta una ruta interna con query y pagina", () => {
    expect(origenValido("/p/x/deals?estado=a&pagina=2")).toBe("/p/x/deals?estado=a&pagina=2");
  });

  it("acepta una ruta sin query", () => {
    expect(origenValido("/p/x/deals")).toBe("/p/x/deals");
  });

  it("rechaza una ruta protocol-relative (//host)", () => {
    expect(origenValido("//evil.com")).toBeNull();
  });

  it("rechaza el truco del backslash (/\\host)", () => {
    expect(origenValido("/\\evil.com")).toBeNull();
  });

  it("rechaza una URL con esquema", () => {
    expect(origenValido("https://x")).toBeNull();
    expect(origenValido("javascript:alert(1)")).toBeNull();
  });

  it("rechaza vacio y null", () => {
    expect(origenValido("")).toBeNull();
    expect(origenValido(null)).toBeNull();
    expect(origenValido(undefined)).toBeNull();
  });

  it("rechaza lo que no empieza por /", () => {
    expect(origenValido("deals")).toBeNull();
    expect(origenValido("p/x/deals")).toBeNull();
  });

  it("rechaza un salto de linea o espacio raro", () => {
    expect(origenValido("/p/x\n/deals")).toBeNull();
    expect(origenValido("/p/x /deals")).toBeNull();
    expect(origenValido("/p/x\t/deals")).toBeNull();
  });

  it("rechaza una ruta demasiado larga", () => {
    expect(origenValido("/" + "a".repeat(1500))).toBeNull();
  });
});

describe("enlaceConVuelta", () => {
  it("agrega ?desde cuando el href no tiene query", () => {
    expect(enlaceConVuelta("/p/x/deals/1", "/p/x/deals")).toBe(
      "/p/x/deals/1?desde=" + encodeURIComponent("/p/x/deals"),
    );
  });

  it("agrega &desde cuando el href ya tiene query", () => {
    expect(enlaceConVuelta("/p/x/deals/1?a=b", "/p/x/deals")).toBe(
      "/p/x/deals/1?a=b&desde=" + encodeURIComponent("/p/x/deals"),
    );
  });

  it("ignora un origen invalido y devuelve el href tal cual", () => {
    expect(enlaceConVuelta("/p/x/deals/1", "//evil.com")).toBe("/p/x/deals/1");
    expect(enlaceConVuelta("/p/x/deals/1?a=b", "https://x")).toBe("/p/x/deals/1?a=b");
    expect(enlaceConVuelta("/p/x/deals/1", "")).toBe("/p/x/deals/1");
  });

  it("reemplaza un desde previo del href", () => {
    expect(enlaceConVuelta("/p/x/deals/1?desde=%2Fviejo", "/p/x/deals")).toBe(
      "/p/x/deals/1?desde=" + encodeURIComponent("/p/x/deals"),
    );
    expect(enlaceConVuelta("/p/x/deals/1?a=b&desde=%2Fviejo", "/p/x/deals")).toBe(
      "/p/x/deals/1?a=b&desde=" + encodeURIComponent("/p/x/deals"),
    );
  });

  it("round-trip: lo que origenValido lee de la URL resultante es el origen original", () => {
    const origen = "/p/x/deals?estado=a&pagina=2";
    const enlace = enlaceConVuelta("/p/x/deals/1", origen);
    const query = new URLSearchParams(enlace.slice(enlace.indexOf("?") + 1));
    expect(origenValido(query.get("desde"))).toBe(origen);
  });
});

describe("etiquetaDeOrigen", () => {
  it("etiqueta cada lista por su path", () => {
    expect(etiquetaDeOrigen("/p/x/deals")).toBe("Deals");
    expect(etiquetaDeOrigen("/p/x/leads")).toBe("Leads");
    expect(etiquetaDeOrigen("/p/x/students")).toBe("Students");
    expect(etiquetaDeOrigen("/calls")).toBe("Calls");
    expect(etiquetaDeOrigen("/inbox")).toBe("Inbox");
    expect(etiquetaDeOrigen("/mi-espacio")).toBe("Mi espacio");
    expect(etiquetaDeOrigen("/nerd-stats")).toBe("Nerd stats");
  });

  it("etiqueta las fichas", () => {
    expect(etiquetaDeOrigen("/p/x/deals/abc")).toBe("Deal");
    expect(etiquetaDeOrigen("/p/x/leads/abc")).toBe("Lead");
  });

  it("etiqueta el dashboard y su lista, con y sin programa", () => {
    expect(etiquetaDeOrigen("/hub")).toBe("Hub");
    expect(etiquetaDeOrigen("/hub/lista")).toBe("Hub · lista");
    expect(etiquetaDeOrigen("/p/x/hub")).toBe("Hub");
    expect(etiquetaDeOrigen("/p/x/hub/lista")).toBe("Hub · lista");
  });

  it("lo desconocido es Atras", () => {
    expect(etiquetaDeOrigen("/otra/cosa")).toBe("Atras");
  });

  it("agrega · filtrados cuando hay un filtro distinto de pagina", () => {
    expect(etiquetaDeOrigen("/calls?resultado=show")).toBe("Calls · filtrados");
    expect(etiquetaDeOrigen("/p/x/deals?canal=meta")).toBe("Deals · filtrados");
  });

  it("solo pagina NO cuenta como filtrado", () => {
    expect(etiquetaDeOrigen("/p/x/leads?pagina=2")).toBe("Leads");
  });

  it("la vista (tabla/kanban) NO cuenta como filtrado", () => {
    expect(etiquetaDeOrigen("/p/x/deals?vista=tabla")).toBe("Deals");
    expect(etiquetaDeOrigen("/p/x/deals?vista=tabla&pagina=2")).toBe("Deals");
    expect(etiquetaDeOrigen("/p/x/deals?vista=tabla&canal=meta")).toBe("Deals · filtrados");
  });

  it("la tab de Mi espacio NO cuenta como filtrado", () => {
    expect(etiquetaDeOrigen("/mi-espacio?tab=canales")).toBe("Mi espacio");
  });

  it("la pestaña (seccion, ticket 193) NO cuenta como filtrado", () => {
    expect(etiquetaDeOrigen("/p/x/inbox?seccion=por-settear")).toBe("Inbox");
    expect(etiquetaDeOrigen("/p/x/inbox?seccion=por-settear&calidad=high")).toBe("Inbox · filtrados");
  });

  it("un filtro ademas de pagina SI cuenta como filtrado", () => {
    expect(etiquetaDeOrigen("/p/x/leads?pagina=2&calidad=high")).toBe("Leads · filtrados");
  });
});

describe("destinoDeVolver", () => {
  const porDefecto = { href: "/p/x/deals", etiqueta: "Deals" };

  it("usa el origen valido y su etiqueta", () => {
    expect(destinoDeVolver("/calls?resultado=show", porDefecto)).toEqual({
      href: "/calls?resultado=show",
      etiqueta: "Calls · filtrados",
    });
  });

  it("cae a por defecto con un origen invalido o ausente", () => {
    expect(destinoDeVolver("//evil.com", porDefecto)).toEqual(porDefecto);
    expect(destinoDeVolver(undefined, porDefecto)).toEqual(porDefecto);
    expect(destinoDeVolver(null, porDefecto)).toEqual(porDefecto);
  });
});

describe("origenDeLaPagina", () => {
  it("arma path+query, repite arrays y omite undefined", () => {
    expect(
      origenDeLaPagina("/p/x/leads", { calidad: "high", pagina: "2", vacio: undefined }),
    ).toBe("/p/x/leads?calidad=high&pagina=2");
    expect(origenDeLaPagina("/p/x/deals", { canal: ["a", "b"] })).toBe("/p/x/deals?canal=a&canal=b");
    expect(origenDeLaPagina("/p/x/inbox", {})).toBe("/p/x/inbox");
  });
});
