import { describe, expect, it } from "vitest";
import { MAPEO_FORMULARIO, OBLIGATORIOS_FORMULARIO } from "@/lib/sheets/mapeo";
import { resolverColumnas, MapeoInvalidoError } from "@/lib/ingesta/mapeo-de-columnas";
import { parsearFecha } from "@/lib/ingesta/fecha-de-celda";
import { normalizarEmail } from "@/lib/ingesta/identidad";

describe("normalizarEmail", () => {
  it("baja a minusculas y recorta", () => {
    expect(normalizarEmail("  Michael@Retia.CO ")).toBe("michael@retia.co");
  });
  it("rechaza lo que no es correo", () => {
    expect(normalizarEmail("sin arroba")).toBeNull();
    expect(normalizarEmail("")).toBeNull();
    expect(normalizarEmail(null)).toBeNull();
  });
});

/**
 * Las aserciones van sobre toISOString y no sobre getDate()/getMonth(), que son
 * getters locales: con esos, el mismo test pasa o falla segun la zona de la maquina
 * que lo corre, que es justo el defecto que F-05 arregla.
 */
describe("parsearFecha", () => {
  it("lee el formato colombiano d/m/yyyy en hora de Colombia, no m/d", () => {
    // 7 de agosto 14:30 en Bogota (UTC-5) = 19:30 UTC. No 8 de julio.
    expect(parsearFecha("7/8/2026 14:30:00")!.toISOString()).toBe("2026-08-07T19:30:00.000Z");
  });

  it("distingue dias que serian ambiguos", () => {
    // 3 de diciembre 00:00 en Bogota = 05:00 UTC del 3. No 12 de marzo.
    expect(parsearFecha("3/12/2026")!.toISOString()).toBe("2026-12-03T05:00:00.000Z");
  });

  it("no depende de la zona horaria del proceso", () => {
    // F-05: la maquina de Michael es UTC-5 y una funcion de Vercel es UTC. El mismo
    // texto tiene que dar el mismo instante en las dos, porque la columna destino es
    // timestamptz y "ritmo por dia habil" es una de las metricas centrales.
    // Una aplicacion de las 19:30 cae en el dia siguiente en UTC: es el caso que
    // movia un lead de dia habil.
    expect(parsearFecha("12/8/2026 19:30:00")!.toISOString()).toBe("2026-08-13T00:30:00.000Z");
  });

  it("acepta ISO", () => {
    expect(parsearFecha("2026-08-19")!.getUTCFullYear()).toBe(2026);
  });

  it("un dia ISO sin hora es medianoche de Bogota, no de UTC (no retrocede un dia)", () => {
    expect(parsearFecha("2026-09-05")!.toISOString()).toBe("2026-09-05T05:00:00.000Z");
  });

  it("devuelve null en vez de una fecha inventada", () => {
    expect(parsearFecha("")).toBeNull();
    expect(parsearFecha("no es fecha")).toBeNull();
  });

  /**
   * 18-sep: la hoja de Tactical trae `1/1/0001 0:00:00` como centinela de "vacio".
   * Es una fecha SINTACTICAMENTE valida, asi que se parseaba sin error y entraba a
   * la base como el 1 de enero del ano 1. Resultado: 1.034 de 2.622 personas (39%)
   * fuera de todo rango de fechas, invisibles como lead, sin que nada fallara.
   *
   * Un centinela no es una fecha: es la ausencia de una. El piso son dos ordenes de
   * magnitud mas holgado que el dato real mas viejo (2026-06-17), asi que no puede
   * descartar nada legitimo, y ataja tambien el cero de las hojas de calculo
   * (30/12/1899), que es el otro centinela de la familia.
   */
  it("un centinela de 'vacio' es null, no una fecha del ano 1", () => {
    expect(parsearFecha("1/1/0001 0:00:00")).toBeNull();
    expect(parsearFecha("1/1/0001")).toBeNull();
    expect(parsearFecha("0001-01-01T00:00:00")).toBeNull();
    // El cero de Excel y de Google Sheets.
    expect(parsearFecha("30/12/1899")).toBeNull();
  });

  it("lee el ano de dos digitos como 20yy, dia/mes como siempre (ticket 078)", () => {
    // Las pestañas de gestion lo traen asi en ~260 filas, todas de 2026.
    expect(parsearFecha("15/08/26")!.toISOString()).toBe("2026-08-15T05:00:00.000Z");
    expect(parsearFecha("5/9/26 14:30")!.toISOString()).toBe("2026-09-05T19:30:00.000Z");
    // Un doble separador no es una fecha: no se adivina.
    expect(parsearFecha("15/08//26")).toBeNull();
    // Los centinelas siguen siendo de cuatro digitos.
    expect(parsearFecha("1/1/0001")).toBeNull();
  });

  it("el piso no se come ninguna fecha real", () => {
    // La mas vieja de la base real es 2026-06-17; el piso esta en el ano 2000.
    expect(parsearFecha("17/6/2026")!.getUTCFullYear()).toBe(2026);
    expect(parsearFecha("1/1/2000")!.getUTCFullYear()).toBe(2000);
  });
});

describe("resolverColumnas", () => {
  /**
   * F-09: ganaba el PRIMER encabezado que CONTUVIERA el patron. La mayoria de los
   * patrones son largos y especificos, pero `estado: "estado"` es una sola palabra:
   * con "Estado" y "Estado de la llamada" en la misma hoja, el mapeo agarraba el
   * que estuviera mas a la izquierda y nadie se enteraba. Es justo la columna de la
   * que depende el embudo.
   */
  it("prefiere el encabezado exacto sobre el que solo contiene el patron", () => {
    const i = resolverColumnas(
      ["Estado de la llamada", "Correo electronico", "Estado"],
      { estado: "estado", emailNormalizado: "correo electronico" },
    );
    expect(i.estado).toBe(2);
  });

  it("sigue cayendo a coincidencia parcial cuando no hay exacta", () => {
    const i = resolverColumnas(["¿Cual es tu nombre completo?"], { nombre: "nombre completo" });
    expect(i.nombre).toBe(0);
  });

  const encabezadosComunicarte = [
    "¿Cuál es tu nombre completo?",
    "¿Cuál es tu correo electrónico?",
    "¿Cuál es tu número de WhatsApp?",
    "¿Cuánto ganas mensualmente? (en dólares)",
    "¿Qué te motivó a hacer parte del Método Comunicarte?",
    "¿Qué tan urgente es para ti empezar el programa?",
    "¿Cómo se podría describir mejor tu situación profesional?",
    "¿Estás dispuesto y en la capacidad de invertir 697 USD en ti?",
    "Agenda aquí tu entrevista",
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "Submitted At", "Token", "Estado", "atribucion",
  ];

  const encabezadosTactical = [
    "¿Cuál es tu nombre completo?",
    "¿Cuál es tu correo electrónico?",
    "¿Cuál es tu número de WhatsApp?",
    "¿Cuánto ganas mensualmente? (en dólares)",
    "¿Qué te motivó a hacer parte del Programa de Cero a Tactical Investor?",
    "¿Qué tan urgente es para ti empezar el programa para aprender a invertir como un experto?",
    "¿Cómo se podría describir mejor tu situación profesional?",
    "¿Estás dispuesto y en la capacidad de invertir 1.500 USD en ti?",
    "Agenda aquí tu entrevista",
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "Submitted At", "Token", "Estado",
  ];

  it("el mismo mapeo resuelve los dos programas pese a la redaccion distinta", () => {
    for (const encabezados of [encabezadosComunicarte, encabezadosTactical]) {
      const i = resolverColumnas(encabezados, MAPEO_FORMULARIO, OBLIGATORIOS_FORMULARIO);
      expect(i.emailNormalizado).toBe(1);
      expect(i.nombre).toBe(0);
      expect(i.telefono).toBe(2);
      expect(i.fechaAplicacion).toBe(14);
    }
  });

  it("ignora acentos y mayusculas al buscar el encabezado", () => {
    const i = resolverColumnas(["CORREO ELECTRONICO", "Submitted At"], MAPEO_FORMULARIO, []);
    expect(i.emailNormalizado).toBe(0);
  });

  it("falla ruidosamente si falta un campo obligatorio, en vez de adivinar", () => {
    expect(() =>
      resolverColumnas(["nombre", "telefono"], MAPEO_FORMULARIO, OBLIGATORIOS_FORMULARIO),
    ).toThrow(MapeoInvalidoError);
  });

  it("el error dice que busco y que encontro", () => {
    try {
      resolverColumnas(["columna rara"], MAPEO_FORMULARIO, ["emailNormalizado"]);
    } catch (e) {
      expect((e as Error).message).toContain("correo");
      expect((e as Error).message).toContain("columna rara");
    }
  });
});
