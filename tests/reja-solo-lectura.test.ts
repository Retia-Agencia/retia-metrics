import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import { users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable, type BaseDePrueba } from "./helpers/base-de-prueba";

/**
 * Ticket 172 — la reja de SOLO LECTURA de la suplantación ("ver como"), en UN solo lugar:
 * `requireSession`. Una server action (que Next marca con la cabecera `next-action`) se
 * rechaza con 403 y el mensaje "Estás viendo como {nombre}: solo lectura" mientras la
 * vista suplanta a un closer. Las lecturas (sin `next-action`) pasan. `cambiarVista`
 * puede SALIR aunque la vista esté suplantando, porque usa `requireSesionReal`.
 *
 * `auth` se mockea (sesión del developer real); la base es PGlite para que `sesionEfectiva`
 * valide el closer de verdad. `next/headers` se mockea con una cookie y una cabecera
 * controlables.
 */

const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));

let cookieVista: string | undefined;
let nextAction: string | undefined;
let contentType: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nombre: string) =>
      nombre === "vista" && cookieVista !== undefined ? { name: nombre, value: cookieVista } : undefined,
    set: vi.fn(),
  }),
  headers: async () => ({
    get: (nombre: string) => (nombre === "next-action" ? (nextAction ?? null) : nombre === "content-type" ? (contentType ?? null) : null),
  }),
}));

let db: Db;
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));

describe("reja de solo lectura al suplantar (ticket 172)", () => {
  let base: BaseDePrueba;
  let developerId: string;
  let closerId: string;

  beforeAll(async () => {
    base = await crearBaseReutilizable();
    db = base.db;
  }, 60_000);
  afterAll(async () => {
    await base.cerrar();
  });

  beforeEach(async () => {
    auth.mockReset();
    cookieVista = undefined;
    nextAction = undefined;
    await db.delete(users);
    const [dev] = await db
      .insert(users)
      .values({ email: "dev@retiagrowth.com", rol: "developer", nombre: "Dev Real" })
      .returning();
    developerId = dev.id;
    const [c] = await db
      .insert(users)
      .values({ email: "nico@retiagrowth.com", rol: "closer", nombre: "Nicolás", closerId: "Nico" })
      .returning();
    closerId = c.id;
    auth.mockResolvedValue({
      user: { id: developerId, rol: "developer", operaComoCloser: false, closerId: null, name: "Dev Real", email: "dev@retiagrowth.com" },
    });
  });
  afterEach(() => {
    cookieVista = undefined;
    nextAction = undefined;
  });

  it("una ESCRITURA (cabecera next-action) bajo suplantación lanza 403 con el mensaje de solo lectura", async () => {
    cookieVista = `usuario:${closerId}`;
    nextAction = "accion-forjada"; // Next marca así una server action.
    const { requireSession } = await import("@/lib/auth/guards");
    await expect(requireSession()).rejects.toMatchObject({
      status: 403,
      message: "Estás viendo como Nicolás: solo lectura.",
    });
  });

  it("una LECTURA (sin next-action) bajo suplantación pasa con la sesión del closer", async () => {
    cookieVista = `usuario:${closerId}`;
    nextAction = undefined;
    const { requireSession } = await import("@/lib/auth/guards");
    const session = await requireSession();
    expect(session.user.id).toBe(closerId);
    expect(session.user.rol).toBe("closer");
    expect(session.user.suplantadoPor).toMatchObject({ id: developerId });
  });

  it("bajo suplantación con next-action: la guarda de LECTURA pasa y la de ESCRITURA (requireRole) da 403", async () => {
    cookieVista = `usuario:${closerId}`;
    nextAction = "accion-forjada"; // una server action forjada, como la que arma moverDeal
    const { requireRole, requireOperacionDeLectura } = await import("@/lib/auth/guards");

    // La guarda de lectura (revisarMovimiento, buscarDealsAbiertos) pasa con la sesión del closer.
    const lectura = await requireOperacionDeLectura();
    expect(lectura.user.id).toBe(closerId);
    expect(lectura.user.suplantadoPor).toMatchObject({ id: developerId });

    // La guarda de escritura (la que usa moverDeal) sigue dando el 403 de solo lectura.
    await expect(requireRole("gerente", "closer")).rejects.toMatchObject({
      status: 403,
      message: "Estás viendo como Nicolás: solo lectura.",
    });
  });

  it("sin suplantar, una escritura del developer pasa (la reja solo aplica a la vista suplantada)", async () => {
    cookieVista = undefined;
    nextAction = "accion-forjada";
    const { requireSession } = await import("@/lib/auth/guards");
    const session = await requireSession();
    expect(session.user.id).toBe(developerId);
    expect(session.user.suplantadoPor).toBeUndefined();
  });

  it("requireSesionReal ignora la suplantación: devuelve al developer real (así 'Salir' funciona)", async () => {
    cookieVista = `usuario:${closerId}`;
    nextAction = "accion-forjada";
    const { requireSesionReal } = await import("@/lib/auth/guards");
    const session = await requireSesionReal();
    expect(session.user.id).toBe(developerId);
    expect(session.user.rol).toBe("developer");
    expect(session.user.suplantadoPor).toBeUndefined();
  });

  it("cambiarVista('todo') funciona aunque la vista esté suplantando (sale de la vista)", async () => {
    cookieVista = `usuario:${closerId}`;
    nextAction = "accion-forjada";
    const { cambiarVista } = await import("@/app/(app)/acciones-vista");
    // No lanza: usa el rol REAL (developer) y escribe la cookie.
    await expect(cambiarVista("todo")).resolves.toBeUndefined();
  });
});

/** Ticket 589, ADR 0167: la misma reja para una cuenta de solo lectura, por su rol o por su marca. */
describe("reja de una cuenta de solo lectura (589)", () => {
  const sesion = (rol: string, soloLectura: boolean) =>
    auth.mockResolvedValue({ user: { id: "u-1", rol, soloLectura, operaComoCloser: false, closerId: null, name: "Alguien", email: "alguien@retia.test" } });

  beforeEach(() => {
    auth.mockReset();
    cookieVista = undefined;
    nextAction = undefined;
    contentType = undefined;
  });

  // Falla si una acción forjada escribe con el rol `consulta` o con otro rol más la marca, si se cuela como formulario sin
  // JavaScript (Next lo ejecuta sin `next-action`), o si la reja también cierra las lecturas y lo de su propia cuenta.
  it.each([["consulta", false], ["consulta", true], ["paid_trafficker", true], ["gerente", true]] as const)(
    "%s con marca %s lee y no escribe",
    async (rol, soloLectura) => {
      const { requireSession, requireSessionDeCuentaPropia } = await import("@/lib/auth/guards");
      sesion(rol, soloLectura);
      expect((await requireSession()).user.rol).toBe(rol);

      const negada = { status: 403, message: "Tu cuenta es de solo lectura: no puedes hacer cambios." };
      contentType = "multipart/form-data; boundary=x";
      await expect(requireSession()).rejects.toMatchObject(negada);
      contentType = undefined;
      nextAction = "accion-forjada";
      await expect(requireSession()).rejects.toMatchObject(negada);
      expect((await requireSessionDeCuentaPropia()).user.id).toBe("u-1");
    },
  );

  // Falla si la marca le quita algo al developer (ADR 0025), o si `consulta` entra a las escrituras o al Inbox por la guarda de operación.
  it("la marca no toca al developer, y `consulta` solo pasa la guarda que lee Deals y Calls", async () => {
    const { requireSession, requireConsultaDeOperacion, requireOperacion, requireOperacionDeLectura } = await import("@/lib/auth/guards");
    nextAction = "accion-forjada";
    sesion("developer", true);
    expect((await requireSession()).user.id).toBe("u-1");
    sesion("consulta", false);
    expect((await requireConsultaDeOperacion()).user.id).toBe("u-1");
    await expect(requireOperacionDeLectura()).rejects.toMatchObject({ status: 403 });
    nextAction = undefined;
    await expect(requireOperacion()).rejects.toMatchObject({ status: 403 });
  });
});

/**
 * Ticket 177 — la guarda de SOLO LECTURA (`requireOperacionDeLectura` / `requireSessionDeLectura`):
 * una server action que solo LEE puede correr bajo suplantación. La lista de las que la usan
 * ES la excepción (`ACCIONES_DE_SOLO_LECTURA`), y este guardián falla si una server action usa
 * la guarda de lectura sin estar nombrada. Molde de barrido como `TABLAS_PUENTE_BORRABLES`.
 */
describe("ACCIONES_DE_SOLO_LECTURA: la lista es la excepción (ticket 177)", () => {
  const RAIZ = fileURLToPath(new URL("../", import.meta.url));
  const GUARDAS = ["requireSessionDeLectura", "requireOperacionDeLectura", "requireRoleDeLectura", "requireConsultaDeOperacion", "leerConRol"];

  function archivosDe(dir: string): string[] {
    const abs = path.join(RAIZ, dir);
    if (!fs.existsSync(abs)) return [];
    const salida: string[] = [];
    for (const entrada of fs.readdirSync(abs, { withFileTypes: true })) {
      const ruta = path.join(abs, entrada.name);
      if (entrada.isDirectory()) salida.push(...archivosDe(path.join(dir, entrada.name)));
      else if (entrada.name.endsWith(".ts") || entrada.name.endsWith(".tsx")) salida.push(ruta);
    }
    return salida;
  }

  /** Las server actions exportadas de un archivo que, en su cuerpo, usan la guarda de lectura. */
  function accionesConGuarda(fuente: string, guardas: readonly string[] = GUARDAS): string[] {
    if (!guardas.some((g) => fuente.includes(g))) return [];
    const encontradas: string[] = [];
    // Corta por cada export de función y mira si su cuerpo (hasta el próximo export) usa la guarda.
    const re = /export\s+async\s+function\s+([A-Za-z0-9_]+)/g;
    const marcas: { nombre: string; indice: number }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(fuente)) !== null) marcas.push({ nombre: m[1], indice: m.index });
    for (let i = 0; i < marcas.length; i++) {
      const inicio = marcas[i].indice;
      const fin = i + 1 < marcas.length ? marcas[i + 1].indice : fuente.length;
      const cuerpo = fuente.slice(inicio, fin);
      if (guardas.some((g) => cuerpo.includes(`${g}(`))) encontradas.push(marcas[i].nombre);
    }
    return encontradas;
  }

  /**
   * Un `GET` de `route.ts` no es una server action: Next lo llama por método y nunca trae `next-action`. Los de escritura se
   * siguen reportando aquí, y con su guarda los caza `reja-solo-lectura-handlers.test.ts`.
   */
  const esLecturaHttp = (archivo: string, nombre: string) => /^route\.tsx?$/.test(path.basename(archivo)) && nombre === "GET";

  it("ninguna server action usa la guarda de lectura sin estar en la lista", async () => {
    const { ACCIONES_DE_SOLO_LECTURA } = await import("@/lib/auth/guards");
    const permitidas = new Set<string>(ACCIONES_DE_SOLO_LECTURA);
    const sinNombrar: string[] = [];
    for (const archivo of archivosDe("app")) {
      const fuente = fs.readFileSync(archivo, "utf8");
      for (const accion of accionesConGuarda(fuente)) {
        if (!permitidas.has(accion) && !esLecturaHttp(archivo, accion)) sinNombrar.push(`${path.relative(RAIZ, archivo)} → ${accion}`);
      }
    }
    expect(sinNombrar).toEqual([]);
  });

  // Falla si otra acción se salta la reja de las cuentas de solo lectura (ADR 0167) sin quedar nombrada.
  it("solo las acciones de la propia cuenta usan requireSessionDeCuentaPropia", async () => {
    const { ACCIONES_DE_CUENTA_PROPIA } = await import("@/lib/auth/guards");
    const usan = archivosDe("app").flatMap((archivo) =>
      accionesConGuarda(fs.readFileSync(archivo, "utf8"), ["requireSessionDeCuentaPropia"]));
    expect(usan.sort()).toEqual([...ACCIONES_DE_CUENTA_PROPIA].sort());
  });

  it("el guardián NO es trivial: una acción nueva con la guarda, sin nombrar, se caza", () => {
    const fuente = `
      import { requireOperacionDeLectura } from "@/lib/auth/guards";
      export async function accionNuevaForjada() {
        await requireOperacionDeLectura();
        return { ok: true };
      }
    `;
    const detectadas = accionesConGuarda(fuente);
    expect(detectadas).toContain("accionNuevaForjada");
    // Y como no está en la lista real, el guardián de arriba fallaría por ella.
    const permitidas = new Set<string>(["revisarMovimientoAccion", "buscarDealsAbiertosAccion"]);
    expect(detectadas.some((a) => !permitidas.has(a))).toBe(true);
    // Solo se exceptúa el GET de una ruta: ni otro método, ni una acción que se llame GET.
    expect([esLecturaHttp("app/x/route.ts", "GET"), esLecturaHttp("app/x/route.ts", "POST"), esLecturaHttp("app/x/acciones.ts", "GET")]).toEqual([true, false, false]);
  });

  it("las dos acciones nombradas existen y están en la lista", async () => {
    const { ACCIONES_DE_SOLO_LECTURA } = await import("@/lib/auth/guards");
    expect(ACCIONES_DE_SOLO_LECTURA).toContain("revisarMovimientoAccion");
    expect(ACCIONES_DE_SOLO_LECTURA).toContain("buscarDealsAbiertosAccion");
  });
});
