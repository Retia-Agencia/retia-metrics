import { sql } from "drizzle-orm";
import { guiones, piezas, videosReferentes } from "@/lib/db/schema";

const LETRAS = 160;

const respuesta = sql`(select left(${guiones.texto}, ${sql.raw(String(LETRAS))}) from ${guiones} where ${guiones.id} = ${piezas.guionId})`;
/** Cómo empieza el guion de una pieza, para la miniatura de un video sin imagen: el texto completo no viaja en una lista. Va anidada por lo mismo que `redesDeLaPieza`. */
export const inicioDelGuion = sql<string | null>`${respuesta}`;

const imagen = sql`(select ${videosReferentes.miniaturaUrl} from ${guiones} join ${videosReferentes} on ${videosReferentes.red} = ${guiones.videoRed} and ${videosReferentes.externalId} = ${guiones.videoExternalId} where ${guiones.id} = ${piezas.guionId})`;
/** La imagen del video del que salió su guion, si salió de uno. Antes de mostrarla pasa por `miniaturaQueSeVe`. */
export const miniaturaDelGuion = sql<string | null>`${imagen}`;
