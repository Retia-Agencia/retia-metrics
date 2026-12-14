import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import type { Session } from "next-auth";
import { ROLES, type Rol } from "@/lib/auth/roles";
import { ACCIONES } from "@/lib/mcp/acciones";
import { listasQueAbre } from "@/lib/mcp/cobertura";
import { analizarEntrada, mensajeDeErrorDeZod } from "@/lib/mcp/entrada-invalida";
import { HERRAMIENTAS, type ContextoMcp } from "@/lib/mcp/herramientas";
import { capacidadesMcp } from "@/lib/mcp/herramientas/capacidades";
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
        expect(analisis.mensaje, etiqueta).not.toMatch(/"properties"|"\$schema"/);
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

  // Falla si opciones_de_filtros entrega los filtros del tablero o de Leads a un rol sin tablero_de_deals o buscar_leads.
  it("opciones_de_filtros niega la familia de una herramienta que el rol no tiene", async () => {
    for (const { rol, opera, contexto } of SUJETOS) {
      if (!opcionesDeFiltrosMcp.puede(contexto)) continue;
      for (const [de, duena] of [["tablero", "tablero_de_deals"], ["leads", "buscar_leads"]] as const) {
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
