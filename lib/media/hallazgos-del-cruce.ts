import type { CruceDeCrudo } from "./cruce-de-crudo";
import type { GuionCruzado, Toma } from "./cruzar-guiones";
import { aMinutos } from "./minutos";
import type { CrudoVista, GuionLlevado } from "./tipos-de-grabacion";

/** Del cruce a la lista que marca media: qué se encontró de cada guion y cómo abre su fila. Sin la base: la usa la pantalla. */

export const enMarcha = ({ estado }: Pick<CruceDeCrudo, "estado">) => estado !== "listo" && estado !== "fallo";

/** `carpeta`: el link del crudo en que se buscó. Si después lo corrigen, el video ya no es de ese crudo. */
export interface TomaHallada {
  crudoId: string;
  carpeta: string;
  videoId: string;
  nombre: string;
  desdeSeg: number;
  hastaSeg: number;
}

export interface Hallazgo {
  estado: "encontrado" | "por_revisar" | "no_aparecio" | "corto" | "sin_buscar";
  /** La mejor primero. */
  tomas: TomaHallada[];
  /** El número del otro guion que se dijo en ese mismo tramo. */
  seParece: number | null;
}

/** De más a menos seguro: con varios crudos gana el primero de esta lista. */
const ESTADOS = [
  ["grabado", "encontrado"],
  ["dudoso", "por_revisar"],
  ["no_encontrado", "no_aparecio"],
  ["muy_corto", "corto"],
] as const satisfies readonly (readonly [GuionCruzado["estado"], Hallazgo["estado"]])[];

/** En segundos enteros y sin recortar lo que se dijo. */
export const enSegundos = ({ desde, hasta }: Pick<Toma, "desde" | "hasta">) => ({ desdeSeg: Math.floor(desde), hastaSeg: Math.ceil(hasta) });

/**
 * Un hallazgo por guion, con lo de todos los crudos junto. `guiones`: todos los de la grabación, en su orden. `cruces`: en el orden de
 * los crudos. Nulo si todavía no hay ninguna propuesta.
 */
export function hallazgosDelCruce(guiones: readonly { id: string }[], cruces: readonly CruceDeCrudo[]): ReadonlyMap<string, Hallazgo> | null {
  const propuestas = cruces.flatMap(({ crudoId, url, propuesta }) => (propuesta ? [{ crudoId, carpeta: url, ...propuesta }] : []));
  if (propuestas.length === 0) return null;
  return new Map(guiones.map(({ id }): [string, Hallazgo] => {
    const suyos = propuestas
      .flatMap(({ crudoId, carpeta, videos, guiones: cruzados }) => cruzados.filter((guion) => guion.guionId === id).map((guion) => ({
        seParece: guion.seParece,
        lugar: ESTADOS.findIndex(([estado]) => estado === guion.estado),
        tomas: (guion.toma ? [guion.toma, ...guion.otrasTomas] : []).map((toma): TomaHallada => ({
          crudoId, carpeta, videoId: toma.archivoId, nombre: videos.find((video) => video.id === toma.archivoId)?.nombre ?? "Video", ...enSegundos(toma),
        })),
      })))
      .sort((a, b) => a.lugar - b.lugar);
    const [mejor] = suyos;
    if (!mejor) return [id, { estado: "sin_buscar", tomas: [], seParece: null }];
    return [id, {
      estado: ESTADOS[mejor.lugar]![1],
      tomas: suyos.flatMap((uno) => uno.tomas),
      seParece: guiones.findIndex((guion) => guion.id === mejor.seParece) + 1 || null,
    }];
  }));
}

export interface Marca {
  /** `despues`: la persona todavía no sabe. `sin_decidir`: nadie lo ha mirado. Ninguna de las dos se manda. */
  que: "se_grabo" | "no_se_grabo" | "despues" | "sin_decidir";
  /** En qué queda al quitarle la marca. */
  alDesmarcar: "no_se_grabo" | "sin_decidir";
  /** El que escogió la persona. Vacío: el de su toma o, sin ella, el mismo del anterior. */
  crudoId: string;
  /** De dónde salieron el video y los minutos, si salieron del cruce. */
  toma: TomaHallada | null;
  conMinutos: boolean;
  desde: string;
  hasta: string;
  motivo: string;
  volverAProponer: boolean;
}

/** El crudo de una toma es solo de su fila: no cuenta como escogido por la persona. */
export const conToma = (marca: Marca, toma: TomaHallada): Marca =>
  ({ ...marca, crudoId: "", toma, conMinutos: false, desde: aMinutos(toma.desdeSeg), hasta: aMinutos(toma.hastaSeg) });

/** La misma toma aunque la pantalla se haya vuelto a leer. */
export const claveDeToma = ({ crudoId, videoId, desdeSeg, hastaSeg }: TomaHallada) => [crudoId, videoId, desdeSeg, hastaSeg].join(" ");

/** Sin propuesta, todo se grabó. Con ella, solo lo encontrado. El que ya tenía motivo abre como estaba. */
export function marcaInicial(guion: Pick<GuionLlevado, "motivo" | "volverAProponer">, hallazgo?: Hallazgo): Marca {
  const sinDecidir = guion.motivo === null && hallazgo !== undefined && hallazgo.estado !== "encontrado";
  const marca: Marca = {
    que: guion.motivo !== null ? "no_se_grabo" : sinDecidir ? "sin_decidir" : "se_grabo",
    alDesmarcar: sinDecidir ? "sin_decidir" : "no_se_grabo",
    crudoId: "", toma: null, conMinutos: false, desde: "", hasta: "", motivo: guion.motivo ?? "", volverAProponer: guion.volverAProponer,
  };
  return hallazgo?.tomas[0] ? conToma(marca, hallazgo.tomas[0]) : marca;
}

/** Marcar una fila que se tocó antes de que llegara su hallazgo también le pone su toma, si la persona no le puso nada. */
export function alMarcar(marca: Marca, hallazgo?: Hallazgo): Marca {
  const vacia = !marca.toma && marca.crudoId === "" && marca.desde === "" && marca.hasta === "";
  const toma = vacia ? hallazgo?.tomas[0] : undefined;
  return { ...(toma ? conToma(marca, toma) : marca), que: "se_grabo" };
}

/** Los minutos y el video del crudo anterior no sirven en el nuevo. Lo que escribió la persona sin una toma se conserva. */
export function alCambiarDeCrudo(marca: Marca, crudoId: string, hallazgo?: Hallazgo): Marca {
  const toma = hallazgo?.tomas.find((una) => una.crudoId === crudoId);
  return { ...(toma ? conToma(marca, toma) : sinToma(marca)), crudoId };
}

const sinToma = (marca: Marca): Marca => (marca.toma ? { ...marca, toma: null, desde: "", hasta: "" } : marca);

/** El de la pieza del guion de antes, si ya la tiene. */
type GuionDeLaLista = Pick<GuionLlevado, "id" | "motivo" | "volverAProponer"> & { crudoAnterior: string | null };

export interface FilaDelCruce<G> {
  guion: G;
  hallazgo: Hallazgo | undefined;
  /** La que se guarda al cambiar algo: en ella un crudo heredado sigue vacío. */
  propia: Marca;
  /** La que se ve y se manda. */
  marca: Marca;
}

/**
 * Las filas como se ven, con su crudo ya resuelto. Se graba en orden: cada video hereda el crudo del anterior hasta que la persona
 * escoge otro. `tocadas`: las filas que la persona ya cambió; un resultado nuevo no las mueve.
 */
export function filasDelCruce<G extends GuionDeLaLista>(
  guiones: readonly G[],
  crudos: readonly CrudoVista[],
  tocadas: Readonly<Record<string, Marca>>,
  hallazgos: ReadonlyMap<string, Hallazgo> | null,
): FilaDelCruce<G>[] {
  const existe = (id: string | null) => crudos.some((crudo) => crudo.id === id);
  let heredado = crudos[0]?.id ?? "";
  return guiones.map((guion) => {
    const hallazgo = hallazgos?.get(guion.id);
    const guardada = tocadas[guion.id] ?? marcaInicial(guion, hallazgo);
    const { toma } = guardada;
    const propia = toma && !crudos.some((crudo) => crudo.id === toma.crudoId && crudo.url === toma.carpeta) ? sinToma(guardada) : guardada;
    heredado = [propia.crudoId, guion.crudoAnterior].find((id): id is string => !!id && existe(id)) ?? heredado;
    return {
      guion,
      hallazgo,
      propia,
      marca: {
        ...propia,
        crudoId: existe(propia.crudoId) ? propia.crudoId : propia.toma?.crudoId ?? heredado,
        // Sin crudo no hay de dónde sacar el video.
        que: propia.que === "se_grabo" && crudos.length === 0 ? "no_se_grabo" : propia.que,
      },
    };
  });
}
