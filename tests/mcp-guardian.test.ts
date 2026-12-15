import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import type { Session } from "next-auth";
import { ROLES, type Rol } from "@/lib/auth/roles";
import { ACCIONES, type AccionMcp } from "@/lib/mcp/acciones";
import { cambiosDeDinero, montosSinMoneda } from "@/lib/mcp/acciones/resumen";
import { exigirLlavesSinRepetir } from "@/lib/mcp/lotes";
import { listasQueAbre } from "@/lib/mcp/cobertura";
import { analizarEntrada, mensajeDeErrorDeZod } from "@/lib/mcp/entrada-invalida";
import { ejecutarHerramienta, HERRAMIENTAS, type ContextoMcp } from "@/lib/mcp/herramientas";
import { TAMANO_MAXIMO_DE_PAGINA_MCP } from "@/lib/mcp/herramientas/paginacion";
import { fechasDelPeriodo } from "@/lib/mcp/herramientas/periodo";
import { ARGUMENTOS_DEL_PERIODO_DE_CIFRAS, ARGUMENTOS_QUE_NO_FILTRAN, filtroAplicado, filtrosAplicadosDe } from "@/lib/mcp/salidas/filtros-aplicados";
import { capacidadesMcp } from "@/lib/mcp/herramientas/capacidades";
import { consultarMetricaMcp } from "@/lib/mcp/herramientas/metricas";
import { opcionesDeFiltrosMcp } from "@/lib/mcp/herramientas/operacion";
import { promptsPara } from "@/lib/mcp/prompts";
import { capacidadParaMetrica } from "@/lib/queries/metricas-con-filas";

const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/**
 * Contrato de las herramientas del MCP hacia el cliente (otra máquina): permiso, entrada estricta y anotaciones seguras.
 * Que el MCP no haga SQL propio ni decida roles a mano lo vigila ESLint (`eslint.config.mjs`, regla de `lib/mcp/`).
 */
describe("contrato de seguridad del dominio MCP", () => {
  it("cada herramienta registrada declara permiso, entrada estricta y solo confirmar cambia datos", () => {
    for (const herramienta of HERRAMIENTAS) {
      expect(typeof herramienta.puede).toBe("function");
      expect(herramienta.soloLectura).toBe(herramienta.nombre !== "confirmar_cambio");
      expect(herramienta.titulo.trim()).not.toBe("");
      expect(herramienta.entrada.safeParse({ campo_ajeno: true }).success).toBe(false);
    }
  });

  it("el servidor publica las cuatro anotaciones seguras y valida el esquema de salida", () => {
    const fuente = fs.readFileSync(path.join(RAIZ, "lib", "mcp", "servidor.ts"), "utf8");
    expect(fuente).toContain("readOnlyHint: herramienta.soloLectura");
    expect(fuente).toContain("idempotentHint: herramienta.soloLectura");
    expect(fuente).toContain("openWorldHint: false");
    expect(fuente).toContain("destructiveHint: herramienta.destructiva ?? false");
    expect(fuente).toContain("outputSchema: esquemaPublicado(herramienta.salida)");
    expect(fuente).toContain("herramienta.salida.safeParse(estructurado)");
  });

  it("ningún archivo de lib/mcp lee la request de Next: ni rolDeVista, ni alcanceDeDeals, ni cookies ni headers (ADR 0119 punto 8)", () => {
    // Fuera de una request de Next esas funciones revientan; el rol y el alcance salen de contexto.rol (alcanceDeDealsDeRol).
    const prohibido = /\b(rolDeVista|alcanceDeDeals)\b|["']next\/headers["']/;
    const archivos: string[] = [];
    const recorrer = (dir: string) => {
      for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
        const ruta = path.join(dir, entrada.name);
        if (entrada.isDirectory()) recorrer(ruta);
        else if (/\.tsx?$/.test(entrada.name)) archivos.push(ruta);
      }
    };
    recorrer(path.join(RAIZ, "lib", "mcp"));
    const infractores = archivos.filter((archivo) => prohibido.test(fs.readFileSync(archivo, "utf8"))).map((a) => path.relative(RAIZ, a));
    expect(infractores).toEqual([]);
  });
});

/** Una entrada que casi ningún campo acepta: listas anidadas donde se espera texto, número, enum u objeto. */
const VALOR_INVALIDO = [[[]]];
const ZOD_EN_INGLES = /\b(Invalid|expected|received|Too small|Too big|Unrecognized|Required)\b/;

describe("una entrada inválida responde en español y sin el esquema", () => {
  // Falla si el mapa de errores deja de aplicarse (vuelve el texto de zod en inglés) o si el mensaje vuelve a pegar el esquema JSON entero.
  it("en toda herramienta y toda acción del registro", () => {
    // Falla si un campo unión (periodo: atajos o mes AAAA-MM) vuelve a pegar su esquema JSON (anyOf, pattern) tras el mensaje.
    const unionInvalida = analizarEntrada(consultarMetricaMcp.entrada, { metrica: "ventas", programa: "x", periodo: "2026-13" });
    if (!unionInvalida.success) expect(unionInvalida.mensaje).not.toMatch(/anyOf|oneOf|allOf|"pattern"|"type":|"enum"/);

    const casos = [
      ...HERRAMIENTAS.map((herramienta) => ({ nombre: herramienta.nombre, esquema: herramienta.entrada, ejemplo: undefined })),
      ...ACCIONES.map((accion) => ({ nombre: accion.clave, esquema: accion.argumentos, ejemplo: accion.ejemplo as Record<string, unknown> })),
    ];
    for (const { nombre, esquema, ejemplo } of casos) {
      const entradas = [{}, { campo_ajeno: true }, ...Object.keys(esquema.shape).map((campo) => ({ [campo]: VALOR_INVALIDO }))];
      for (const entrada of entradas) {
        const analisis = analizarEntrada(esquema, entrada, ejemplo);
        if (analisis.success) continue;
        const etiqueta = `${nombre} ${JSON.stringify(entrada)}: ${analisis.mensaje}`;
        expect(analisis.mensaje, etiqueta).not.toMatch(ZOD_EN_INGLES);
        expect(analisis.mensaje, etiqueta).not.toMatch(/"properties"|"\$schema"|anyOf|oneOf|allOf|"pattern"|"type":/);
        expect(analisis.mensaje.length, etiqueta).toBeLessThan(2_000);
        // Falla si un ZodError lanzado dentro de una acción (un `.parse` en revisar o aplicar) vuelve a salir en inglés.
        const lanzado = esquema.safeParse(entrada);
        if (!lanzado.success) expect(mensajeDeErrorDeZod(lanzado.error), etiqueta).not.toMatch(ZOD_EN_INGLES);
      }
    }
  });
});

function contextoDe(rol: Rol, operaComoCloser: boolean): ContextoMcp {
  const session = { user: { id: crypto.randomUUID(), rol, operaComoCloser, alcanceLimitado: false } } as Session;
  return { db: null as never, session, rol, tokenId: "guardian", escritura: true, conexionDeLectura: {} as never };
}

const SUJETOS = ROLES.flatMap((rol) => [false, true].map((opera) => ({ rol, opera, contexto: contextoDe(rol, opera) })));

describe("lo que el MCP ofrece a un rol, el rol lo puede usar", () => {
  // Falla si capacidades ofrece una consulta o acción que la puerta del servidor le niega al mismo rol, o consultar_metrica a
  // quien no abre ninguna lista.
  it("toda consulta y acción de capacidades pasa la misma puerta que la ejecuta", async () => {
    for (const { rol, opera, contexto } of SUJETOS) {
      const { estructurado } = await capacidadesMcp.ejecutar(contexto, capacidadesMcp.entrada.parse({}));
      const { consultas, acciones } = estructurado as { consultas: Array<{ nombre: string }>; acciones: Array<{ clave: string }> };
      const etiqueta = `${rol}${opera ? " que opera como closer" : ""}`;
      for (const { nombre } of consultas) {
        expect(HERRAMIENTAS.find((herramienta) => herramienta.nombre === nombre)?.puede(contexto), `${etiqueta}: ${nombre}`).toBe(true);
      }
      if (consultas.some(({ nombre }) => nombre === "consultar_metrica")) {
        expect(listasQueAbre({ rol, herramientas: new Set(["consultar_metrica"]) }).length, `${etiqueta}: consultar_metrica`).toBeGreaterThan(0);
      }
      for (const { clave } of acciones) {
        expect(ACCIONES.find((accion) => accion.clave === clave)?.puede(contexto), `${etiqueta}: ${clave}`).toBe(true);
      }
    }
  });

  // Falla si un prompt se publica a un rol que no abre las métricas que su encargo pide (cierre_de_mes a pauta) o que no tiene
  // sus herramientas.
  it("todo prompt publicado a un rol nombra solo herramientas y listas que ese rol abre", async () => {
    for (const { rol, opera, contexto } of SUJETOS) {
      const herramientas = new Set(HERRAMIENTAS.filter((herramienta) => herramienta.puede(contexto)).map((herramienta) => herramienta.nombre));
      for (const prompt of promptsPara({ rol, herramientas })) {
        const etiqueta = `${rol}${opera ? " que opera como closer" : ""}: ${prompt.nombre}`;
        expect(prompt.herramientas.every((nombre) => herramientas.has(nombre)), etiqueta).toBe(true);
        for (const metrica of prompt.metricas) expect(capacidadParaMetrica({ metrica, tieneOrigen: false })(rol), `${etiqueta} ${metrica}`).toBe(true);
      }
    }
    const pauta = contextoDe("paid_trafficker", false);
    const dePauta = promptsPara({ rol: "paid_trafficker", herramientas: new Set(HERRAMIENTAS.filter((h) => h.puede(pauta)).map((h) => h.nombre)) });
    expect(dePauta.map((prompt) => prompt.nombre)).not.toContain("cierre_de_mes");
  });

  // Falla si opciones_de_filtros entrega los filtros del tablero, de Leads o de hechos a un rol sin tablero_de_deals, buscar_leads o consultar_hechos.
  it("opciones_de_filtros niega la familia de una herramienta que el rol no tiene", async () => {
    for (const { rol, opera, contexto } of SUJETOS) {
      if (!opcionesDeFiltrosMcp.puede(contexto)) continue;
      for (const [de, duena] of [["tablero", "tablero_de_deals"], ["leads", "buscar_leads"], ["hechos", "consultar_hechos"]] as const) {
        if (HERRAMIENTAS.find((herramienta) => herramienta.nombre === duena)!.puede(contexto)) continue;
        await expect(opcionesDeFiltrosMcp.ejecutar(contexto, opcionesDeFiltrosMcp.entrada.parse({ programa: "x", de })), `${rol}${opera ? " que opera como closer" : ""}: ${de}`)
          .rejects.toMatchObject({ status: 403, causa: "opciones_por_rol" });
      }
    }
  });

  // Falla si capacidades vuelve a contestar con listas vacías lo que el rol no tiene, en vez de decir qué sí tiene.
  it("pedirle a capacidades una herramienta que el rol no tiene responde con las que sí tiene", async () => {
    const pauta = contextoDe("paid_trafficker", false);
    await expect(capacidadesMcp.ejecutar(pauta, capacidadesMcp.entrada.parse({ herramienta: "buscar" })))
      .rejects.toMatchObject({ status: 403, message: expect.stringMatching(/^No puedes usar esta herramienta con tu rol: buscar\. Herramientas disponibles: .*pauta_roas/) });
  });
});

const ID_DE_PROGRAMA = "00000000-0000-4000-8000-0000000000a1";
const UBICACION = { programId: ID_DE_PROGRAMA, nombre: null, antes: null, personaId: "00000000-0000-4000-8000-0000000000a2" };

/** El primer objetivo del ejemplo de la acción, con el programa que el centro llena (`programaDelPedido`). */
function objetivoDelEjemplo(accion: (typeof ACCIONES)[number], cambios: Record<string, unknown> = {}) {
  const ejemplo = { ...("programa_id" in accion.argumentos.shape ? { programa_id: ID_DE_PROGRAMA } : {}), ...accion.ejemplo, ...cambios };
  return (accion as AccionMcp).objetivos(ejemplo as never)[0];
}

/** Las llaves de dos filas, como las revisa `preparar_accion`: la segunda lanza si repite una de la primera. */
function dosFilas(accion: (typeof ACCIONES)[number], primera: Record<string, unknown>, segunda: Record<string, unknown>) {
  const vistas = new Map<string, number>();
  exigirLlavesSinRepetir(vistas, (accion as AccionMcp).llaveDeRepetido(objetivoDelEjemplo(accion, primera), UBICACION), 1);
  return () => exigirLlavesSinRepetir(vistas, (accion as AccionMcp).llaveDeRepetido(objetivoDelEjemplo(accion, segunda), UBICACION), 2);
}

describe("toda acción declara qué no se repite en un lote, qué hace afuera y el dinero con su moneda", () => {
  // Falla si una acción devuelve una llave vacía (un lote con el mismo registro dos veces se aprobaría entero) o si el centro
  // deja de rechazar la llave repetida.
  it("cada acción del registro nombra el registro que cambia, y un lote que lo repite se rechaza", () => {
    for (const accion of ACCIONES) {
      const llaves = (accion as AccionMcp).llaveDeRepetido(objetivoDelEjemplo(accion), UBICACION);
      expect(llaves.length, accion.clave).toBeGreaterThan(0);
      expect(dosFilas(accion, {}, {}), accion.clave).toThrow(/Las filas 1 y 2 del lote son del mismo registro/);
    }
  });

  // Falla si vuelve H-ACD-2 (la misma llamada suelta colgada de dos deals en un lote) o H-ACM-4 (el mismo comprobante en dos
  // abonos de un lote), o si el comprobante repetido confirmado a propósito deja de pasar.
  it("lo que no es el objetivo tampoco se repite: la llamada suelta y el comprobante", () => {
    const [registrar, asignar] = ["registrar_abono", "asignar_llamada_suelta"].map((clave) => ACCIONES.find((accion) => accion.clave === clave)!);
    const otroDeal = { deal_id: "00000000-0000-4000-8000-0000000000b1" };
    expect(dosFilas(asignar, {}, otroDeal)).toThrow(/repiten la llamada/);
    expect(dosFilas(registrar, {}, otroDeal)).toThrow(/repiten el comprobante/);
    expect(dosFilas(registrar, { confirmar_comprobante_repetido: true }, { ...otroDeal, confirmar_comprobante_repetido: true })).not.toThrow();
    // Falla si el comprobante pierde la distinción de mayúsculas en la ruta (dos archivos distintos chocarían) o si el dominio la gana.
    const comprobante = (url: string) => ({ ...otroDeal, comprobante_url: url });
    expect(dosFilas(registrar, { comprobante_url: "https://example.com/recibos/a.pdf" }, comprobante("https://EXAMPLE.com/recibos/a.pdf"))).toThrow(/repiten el comprobante/);
    expect(dosFilas(registrar, { comprobante_url: "https://example.com/recibos/a.pdf" }, comprobante("https://example.com/recibos/A.pdf"))).not.toThrow();
  });

  // Falla si una acción con efecto fuera del CRM no dice cuál (H-ACD-15, H-ACD-20): la persona confirmaría sin saberlo.
  it("toda acción con efecto externo dice qué hace afuera", () => {
    for (const accion of ACCIONES) {
      if (accion.efectoExterno) expect((accion as AccionMcp).queHaceAfuera?.trim(), accion.clave).toBeTruthy();
    }
  });

  // Falla si un monto sin unidad (saldo, comisión) vuelve a salir en antes o después sin su moneda (H-ACM-16), o si preparar_accion
  // deja de rechazarlo.
  it("todo monto de antes o después lleva su moneda, y el centro lo nombra con ella", () => {
    expect(montosSinMoneda({ antes: { saldo: 500 }, despues: { saldo: 0 } })).toEqual(["saldo"]);
    expect(montosSinMoneda({ antes: { monto: "5", moneda: "COP", valor_vendido_usd: "797.00" }, despues: null })).toEqual([]);
    const dinero = { saldo: { antes: { valor: 500, moneda: "USD" }, despues: { valor: 0, moneda: "USD" } }, comision: { antes: { valor: 10, moneda: "USD" }, despues: { valor: 10, moneda: "USD" } } };
    expect(montosSinMoneda({ antes: { saldo: 500 }, despues: { saldo: 0 }, dinero })).toEqual([]);
    const cambios = cambiosDeDinero(dinero);
    expect(cambios.map((cambio) => cambio.concepto)).toEqual(["saldo"]);
    expect(cambios[0].despues).toMatchObject({ valor: 0, moneda: "USD", legible: expect.stringContaining("0") });
    const fuente = fs.readFileSync(path.join(RAIZ, "lib", "mcp", "herramientas", "acciones.ts"), "utf8");
    expect(fuente).toContain("montosSinMoneda(revision)");
  });
});

describe("lo que toda herramienta hereda del centro (562)", () => {
  // Falla si una herramienta con periodo vuelve a volver «hoy» o vacío un custom sin fechas (tablero_de_deals, buscar_leads), o
  // a rechazar el mes AAAA-MM que acepta el resto.
  it("periodo custom sin fechas falla igual en toda herramienta con periodo, y todas aceptan un mes", async () => {
    const conPeriodo = HERRAMIENTAS.filter((herramienta) => fechasDelPeriodo(herramienta.entrada.shape));
    expect(conPeriodo.map((herramienta) => herramienta.nombre)).toEqual(expect.arrayContaining(["resumen_del_hub", "tablero_de_deals", "buscar_leads"]));
    for (const herramienta of conPeriodo) {
      const [desde, hasta] = fechasDelPeriodo(herramienta.entrada.shape)!;
      await expect(ejecutarHerramienta(herramienta, contextoDe("developer", false), { periodo: "custom" } as never), herramienta.nombre)
        .rejects.toMatchObject({ status: 400, causa: "periodo_custom_sin_fechas", message: `Un periodo custom necesita ${desde} y ${hasta}.` });
      for (const periodo of ["custom", "2026-10"]) expect(herramienta.entrada.shape.periodo.safeParse(periodo).success, `${herramienta.nombre} ${periodo}`).toBe(true);
    }
  });

  // Falla si una herramienta que pagina nace sin tamano_de_pagina, o con otro tope (consultar_metrica y students tenían 50 fijas).
  it("toda herramienta que pagina acepta tamano_de_pagina de 1 al tope común", () => {
    const paginan = HERRAMIENTAS.filter((herramienta) => "pagina" in herramienta.entrada.shape);
    expect(paginan.map((herramienta) => herramienta.nombre)).toEqual(expect.arrayContaining(["consultar_metrica", "students", "buscar_leads", "tablero_de_deals", "cartera_vencida"]));
    for (const herramienta of paginan) {
      const tamano = (herramienta.entrada.shape as Record<string, { safeParse(valor: unknown): { success: boolean } } | undefined>).tamano_de_pagina;
      expect(tamano, herramienta.nombre).toBeDefined();
      for (const valor of [1, TAMANO_MAXIMO_DE_PAGINA_MCP]) expect(tamano!.safeParse(valor).success, `${herramienta.nombre} ${valor}`).toBe(true);
      for (const valor of [0, TAMANO_MAXIMO_DE_PAGINA_MCP + 1]) expect(tamano!.safeParse(valor).success, `${herramienta.nombre} ${valor}`).toBe(false);
    }
  });

  // Falla si una herramienta arma filtros_aplicados a mano o con otra forma, o si un argumento que recorta el total queda fuera
  // de la lista
  // (en una lista, Leads o el tablero, la fecha y su periodo también filtran).
  it("toda herramienta con filtros_aplicados usa la forma compartida y declara cada argumento que filtra", () => {
    const conFiltros = HERRAMIENTAS.filter((herramienta) => "filtros_aplicados" in herramienta.salida.shape);
    expect(conFiltros.map((herramienta) => herramienta.nombre)).toEqual(expect.arrayContaining(["tablero_de_deals", "buscar_leads", "consultar_metrica"]));
    for (const herramienta of conFiltros) {
      expect((herramienta.salida.shape.filtros_aplicados as unknown as { element: unknown }).element, herramienta.nombre).toBe(filtroAplicado);
      expect(herramienta.ejecutar.toString(), `${herramienta.nombre} arma la lista a mano`).toContain("filtrosAplicadosDe");
      const periodoAparte = "periodo" in herramienta.salida.shape;
      const noFiltran = new Set<string>([...ARGUMENTOS_QUE_NO_FILTRAN, ...(periodoAparte ? ARGUMENTOS_DEL_PERIODO_DE_CIFRAS : [])]);
      const muestra = Object.fromEntries(Object.keys(herramienta.entrada.shape).map((campo) => [campo, "x"]));
      const declarados = new Set(filtrosAplicadosDe(muestra, [], { periodoAparte }).map((filtro) => filtro.campo));
      for (const campo of Object.keys(muestra).filter((campo) => !noFiltran.has(campo))) {
        expect(declarados.has(campo), `${herramienta.nombre}: ${campo}`).toBe(true);
      }
    }
    for (const nombre of ["tablero_de_deals", "buscar_leads"]) {
      const herramienta = conFiltros.find((candidata) => candidata.nombre === nombre)!;
      expect("periodo" in herramienta.salida.shape, nombre).toBe(false);
    }
  });
});
