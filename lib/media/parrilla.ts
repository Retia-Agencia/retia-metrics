import { and, asc, between, count, eq, inArray, isNull, or } from "drizzle-orm";
import type { linkDePieza } from "@/lib/atribucion/link-de-pieza";
import { creadores, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { rangoDeMes } from "@/lib/periodo";
import { vigente } from "@/lib/queries/vigente";
import { condicionDeEstado, estadoDePieza } from "./estado-de-pieza";
import type { PiezaVista } from "./tipos-de-vista";

type Pendiente = Pick<PiezaVista, "id" | "nombre" | "red" | "tipo" | "cta" | "fecha" | "link">;

export interface GrupoDeParrilla {
  id: string;
  nombre: string;
  atrasadas: Pendiente[];
  hoy: Pendiente[];
  total: number;
  publicadas: number;
}

export async function parrillaDelDia(
  db: Db,
  lista: { id: string; nombre: string }[],
  hoy: string,
  resolverLink: (pieza: Parameters<typeof linkDePieza>[1]) => Promise<PiezaVista["link"]>,
): Promise<GrupoDeParrilla[]> {
  if (!lista.length) return [];
  const mes = rangoDeMes(hoy.slice(0, 7));
  if (!mes) throw new Error("Fecha de la parrilla inválida");
  // Las piezas con fecha conservan su programa aunque el creador cambie de programa.
  const alcance = and(
    inArray(piezas.creadorId, lista.map((c) => c.id)),
    or(eq(piezas.programId, creadores.programId), and(isNull(piezas.programId), isNull(creadores.programId))),
  );
  const [filas, cumplimiento] = await Promise.all([
    db.select({ pieza: piezas, tipo: tiposPieza.nombre, slug: creadores.slug })
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .where(and(vigente(piezas), alcance, or(
        condicionDeEstado("atrasada", hoy),
        and(condicionDeEstado("programada", hoy), eq(piezas.fechaPublicacion, hoy)),
      )))
      .orderBy(asc(piezas.fechaPublicacion), asc(piezas.nombre), asc(piezas.id)),
    db.select({ creadorId: piezas.creadorId, total: count(), publicadas: count(piezas.publicadaEn) })
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .where(and(vigente(piezas), alcance, eq(piezas.permanente, false), between(piezas.fechaPublicacion, mes.desde, mes.hasta)))
      .groupBy(piezas.creadorId),
  ]);
  const porCreador = new Map(cumplimiento.map((c) => [c.creadorId, c]));
  const grupos = new Map<string, GrupoDeParrilla>();
  for (const { id, nombre } of lista) {
    const mesDelCreador = porCreador.get(id);
    grupos.set(id, { id, nombre, hoy: [], atrasadas: [], total: mesDelCreador?.total ?? 0, publicadas: mesDelCreador?.publicadas ?? 0 });
  }
  const links = await Promise.all(filas.map(({ pieza, tipo, slug }) =>
    resolverLink({ ...pieza, tipo, slug, fecha: pieza.fechaPublicacion })));
  filas.forEach(({ pieza, tipo }, i) => {
    const grupo = grupos.get(pieza.creadorId)!;
    const destino = estadoDePieza(pieza, hoy) === "atrasada" ? grupo.atrasadas : grupo.hoy;
    destino.push({ id: pieza.id, nombre: pieza.nombre, tipo, red: pieza.red, cta: pieza.cta, fecha: pieza.fechaPublicacion, link: links[i] });
  });
  return [...grupos.values()];
}
