import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { and, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { registrarAbono, type AbonoRegistrado } from "@/lib/deals/abonos";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import { validarUrlLocal } from "../scripts/db-local-url";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import type { Db } from "@/lib/db/tipos";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { reclamar } from "@/lib/media/cola-de-transcripcion";
import { anotarFila, anotarFilaSinResultado } from "@/lib/mcp/vistas-previas";

const url = process.env.DATABASE_URL_PRUEBA_POSTGRES;
// PGlite serializa las transacciones y no prueba la exclusion entre conexiones.
// Sin un Postgres local explicito se omite; el servicio del CI lo ejecuta siempre.
const conPostgres = url ? describe : describe.skip;

/**
 * Una base desechable con las migraciones reales y un pool de una conexión por nombre. Las migraciones nombran public: una base
 * desechable las aplica sin reescribirlas ni tocar las tablas de la base indicada en la URL. El usuario local necesita CREATEDB.
 */
async function enBaseDesechable(
  prefijo: string,
  cuerpo: (base: { admin: Pool; nombreBase: string; conectar: (nombre: string) => Pool }) => Promise<void>,
): Promise<void> {
  validarUrlLocal(url!);
  const nombreBase = `${prefijo}_${randomUUID().replaceAll("-", "")}`;
  const urlDePrueba = new URL(url!);
  urlDePrueba.pathname = `/${nombreBase}`;
  validarUrlLocal(urlDePrueba.toString());
  const admin = new Pool({ connectionString: url!, max: 1 });
  const clientes: Pool[] = [];
  let creada = false;
  try {
    await admin.query(`create database "${nombreBase}"`);
    creada = true;
    const conectar = (nombre: string) => {
      const cliente = new Pool({ connectionString: urlDePrueba.toString(), max: 1, application_name: nombre, statement_timeout: 15_000 });
      clientes.push(cliente);
      return cliente;
    };
    await migrate(drizzle(conectar(`${prefijo}_migrar`), { schema }), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
    await cuerpo({ admin, nombreBase, conectar });
  } finally {
    try {
      await Promise.all(clientes.map((cliente) => cliente.end()));
    } finally {
      try {
        if (creada) await admin.query(`drop database "${nombreBase}"`);
      } finally {
        await admin.end();
      }
    }
  }
}

conPostgres("registrarAbono: concurrencia contra Postgres real", () => {
  it("dos conexiones abonan 600 sobre un saldo de 600: solo una entra y la otra se rechaza", async () => {
    await enBaseDesechable("prueba_abonos", async ({ admin, nombreBase, conectar }) => {
      const control = conectar("prueba_abonos_control");
      const db = drizzle(control, { schema });
      const db1 = drizzle(conectar("prueba_abonos_1"), { schema });
      const db2 = drizzle(conectar("prueba_abonos_2"), { schema });

      const [programa] = await db.insert(schema.programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "prueba", nombre: "Prueba" }).returning();
      const [closer] = await db.insert(schema.users).values({ email: "closer@prueba.local", rol: "closer", closerId: "Prueba" }).returning();
      const [lead] = await db.insert(schema.leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "lead@prueba.local" }).returning();
      const [deal] = await db.insert(schema.deals).values({ programId: programa.id, leadId: lead.id, ownerUserId: closer.id, etapa: "ganado_parcial", valorVendidoUsd: "1000" }).returning();
      const [plataforma] = await db.insert(schema.plataformasPago).values({ nombre: "Plataforma concurrencia" }).returning();
      // El abono previo cuelga de la linea con cupo del deal (ADR 0137): el helper la crea.
      await abonoDePrueba(db as unknown as Db, { programId: programa.id, dealId: deal.id, monto: "400", moneda: "USD", fecha: "2026-09-28", comprobanteUrl: "https://prueba.local/400" });

      const actor = { userId: closer.id, rol: "closer", operaComoCloser: false } as const;
      const datos = { dealId: deal.id, monto: "600", fecha: "2026-09-28", plataformaId: plataforma.id, comprobanteUrl: "https://prueba.local/600" };
      const bloqueo = await control.connect();
      let pagos: Promise<PromiseSettledResult<AbonoRegistrado>[]> | undefined;
      let resultados: PromiseSettledResult<AbonoRegistrado>[] = [];
      try {
        await bloqueo.query("begin");
        await bloqueo.query("select id from deals where id = $1 for update", [deal.id]);
        pagos = Promise.allSettled([
          registrarAbono(db1, actor, datos),
          registrarAbono(db2, actor, datos),
        ]);

        // Ambos deben esperar EN la lectura bloqueante. Si se quita el for update del
        // registro, esperan al escribir y este control falla: no basta con terminar sin deuda.
        const limite = Date.now() + 5_000;
        let esperando = 0;
        do {
          const { rows: [fila] } = await admin.query<{ cantidad: number }>(`
            select count(*)::int as cantidad from pg_stat_activity
            where datname = $1
              and application_name in ('prueba_abonos_1', 'prueba_abonos_2')
              and wait_event_type = 'Lock' and lower(query) like '%for update%'
          `, [nombreBase]);
          esperando = fila.cantidad;
          if (esperando === 2) break;
          await new Promise((resolver) => setTimeout(resolver, 25));
        } while (Date.now() < limite);
        expect(esperando, "las dos conexiones esperan el bloqueo del deal antes de leer el saldo").toBe(2);
      } finally {
        try {
          await bloqueo.query("rollback");
        } finally {
          bloqueo.release();
          if (pagos) resultados = await pagos;
        }
      }

      expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rechazados = resultados.filter((r) => r.status === "rejected");
      expect(rechazados).toHaveLength(1);
      // El perdedor entra con el deal ya en Completo: lo frena la reja del deal cerrado.
      expect(rechazados[0].reason).toMatchObject({ status: 409 });
      expect(rechazados[0].reason.message).toContain("El deal está cerrado");
      const saldo = (await saldosDeDeals(db, [deal.id])).get(deal.id)!;
      expect(saldo).toMatchObject({ abonado: 1000, saldo: 0, abonosVigentes: 2 });
      expect(saldo.saldo).toBeGreaterThanOrEqual(0);
      const [final] = await db.select().from(schema.deals).where(and(eq(schema.deals.id, deal.id), vigente(schema.deals)));
      expect(final.etapa).toBe("ganado_completo");
    });
  }, 60_000);
});

conPostgres("mcp_vistas_previas: anotar contra Postgres real", () => {
  // Falla si anotarFilaSinResultado lee primero y escribe después: con el COMMIT de la fila aplicada en vuelo no la ve, anota «no se
  // aplicó» encima, la IA prepara otra vez tras una respuesta perdida y el pago entra dos veces.
  it("«no se aplicó» espera el COMMIT de la fila aplicada y no la tapa", async () => {
    await enBaseDesechable("prueba_vistas", async ({ admin, nombreBase, conectar }) => {
      const db = drizzle(conectar("prueba_vistas_control"), { schema });
      const dbA = drizzle(conectar("prueba_vistas_a"), { schema });
      const dbB = drizzle(conectar("prueba_vistas_b"), { schema });
      const [programa] = await db.insert(schema.programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "prueba", nombre: "Prueba" }).returning();
      const [usuario] = await db.insert(schema.users).values({ email: "closer@prueba.local", rol: "closer", closerId: "Prueba" }).returning();
      const venceEn = new Date(Date.now() + 10 * 60_000);
      const [token] = await db.insert(schema.mcpTokens).values({ userId: usuario.id, nombre: "Prueba", hash: randomUUID(), venceEn }).returning();
      const [vista] = await db.insert(schema.mcpVistasPrevias).values({
        tokenId: token.id, userId: usuario.id, programId: programa.id, accion: "registrar_abono", argumentos: {}, huellas: [], vistaPrevia: [], venceEn,
      }).returning();
      const objetivo = randomUUID();

      let anotacion: Promise<void> | undefined;
      await dbA.transaction(async (tx) => {
        await anotarFila(tx as unknown as Db, vista.id, { objetivo_id: objetivo, estado: "aplicada" });
        anotacion = anotarFilaSinResultado(dbB as unknown as Db, vista.id, { objetivo_id: objetivo, estado: "rechazada" });
        const limite = Date.now() + 5_000;
        let esperando = 0;
        do {
          const { rows: [fila] } = await admin.query<{ cantidad: number }>(`
            select count(*)::int as cantidad from pg_stat_activity
            where datname = $1 and application_name = 'prueba_vistas_b' and wait_event_type = 'Lock'
          `, [nombreBase]);
          esperando = fila.cantidad;
          if (esperando === 1) break;
          await new Promise((resolver) => setTimeout(resolver, 25));
        } while (Date.now() < limite);
        expect(esperando, "la anotación de B espera el bloqueo de la fila que A escribió").toBe(1);
      });
      await anotacion;

      const [{ resultado }] = await db.select().from(schema.mcpVistasPrevias).where(eq(schema.mcpVistasPrevias.id, vista.id));
      expect(resultado).toEqual([{ objetivo_id: objetivo, estado: "aplicada" }]);
    });
  }, 60_000);
});

conPostgres("la cola de transcripción: dos procesos contra Postgres real", () => {
  // Falla si se quita FOR UPDATE SKIP LOCKED: el segundo proceso va por el mismo video, se queda esperando al primero y después lo paga otra vez.
  it("dos procesos a la vez se llevan videos distintos sin esperarse", async () => {
    await enBaseDesechable("prueba_cola", async ({ conectar }) => {
      const db1 = drizzle(conectar("prueba_cola_1"), { schema });
      const db2 = drizzle(conectar("prueba_cola_2"), { schema });
      await db1.insert(schema.transcripciones).values(
        ["1", "2"].map((externalId) => ({ red: "tiktok", externalId, url: `https://www.tiktok.com/@ana.prueba/video/${externalId}`, estado: "pendiente" as const, origen: "manual" })),
      );
      await enTransaccion(db1, async (tx) => {
        const primero = await reclamar(tx);
        const segundo = await reclamar(db2);
        expect(primero).not.toBeNull();
        expect(segundo).not.toBeNull();
        expect(segundo!.id).not.toBe(primero!.id);
      });
      expect(await reclamar(db2)).toBeNull();
    });
  }, 60_000);
});
