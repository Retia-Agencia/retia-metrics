import { z } from "zod";
import type { TipoDePush } from "@/lib/archivos/reglas";
import type { pushPlantillas } from "@/lib/db/schema";
import { ErrorDeApp } from "@/lib/errors";
import { variablesDe, type BotonDePush, type VariableDePush } from "@/lib/pushes/reglas";
import { llamarAKapso } from "./cliente";

type Fetch = typeof globalThis.fetch;
type Credenciales = { llaveApi: string; phoneNumberId: string; wabaId: string };
type Plantilla = typeof pushPlantillas.$inferSelect;

/** Lo que Meta decidió de una plantilla, con nuestras palabras. */
export type RespuestaDeMeta = Pick<Plantilla, "estado" | "motivo" | "categoria"> & { plantillaMetaId: string };

const esquemaPlantilla = z.object({
  id: z.string(),
  status: z.string(),
  category: z.string().nullish(),
  rejected_reason: z.string().nullish(),
});

const ESTADOS = new Map<string, Plantilla["estado"]>([
  ["PENDING", "en_revision"],
  ["IN_APPEAL", "en_revision"],
  ["APPROVED", "aprobada"],
  ["REJECTED", "rechazada"],
  ["PAUSED", "pausada"],
  ["DISABLED", "bloqueada"],
]);

const OTRA_CATEGORIA = "Meta dice que el contenido no corresponde a un aviso sobre la cita.";
const CONTRA_POLITICAS = "Meta dice que el contenido va contra sus políticas.";
const RAZONES = new Map([
  ["ABUSIVE_CONTENT", CONTRA_POLITICAS],
  ["PROMOTIONAL", CONTRA_POLITICAS],
  ["SCAM", CONTRA_POLITICAS],
  ["INCORRECT_CATEGORY", OTRA_CATEGORIA],
  ["TAG_CONTENT_MISMATCH", OTRA_CATEGORIA],
  ["INVALID_FORMAT", "Meta dice que el formato del mensaje no es válido."],
]);

function traducir(plantilla: z.infer<typeof esquemaPlantilla>): RespuestaDeMeta {
  const conocido = ESTADOS.get(plantilla.status);
  const motivo = !conocido ? "Meta la tiene en un estado que no reconocemos, así que no se envía. El detalle está en Kapso."
    : conocido === "rechazada" ? RAZONES.get(plantilla.rejected_reason ?? "") ?? "Meta no dijo por qué. El detalle está en Kapso."
      : null;
  return { plantillaMetaId: plantilla.id, estado: conocido ?? "bloqueada", motivo, categoria: plantilla.category ?? null };
}

const rutaDePlantillas = (wabaId: string) => `/meta/whatsapp/v24.0/${wabaId}/message_templates`;

/** Encuentra la que Meta ya creó aunque su respuesta se haya perdido. */
export async function buscarPlantilla(kapso: Credenciales, nombre: string, f: Fetch): Promise<RespuestaDeMeta | null> {
  const { data } = await llamarAKapso(
    kapso.llaveApi, `${rutaDePlantillas(kapso.wabaId)}?name=${nombre}&limit=100`,
    z.object({ data: z.array(esquemaPlantilla.extend({ name: z.string() })) }), f,
  );
  // Meta no promete que el filtro sea exacto, y `_v1` también está en `_v10`.
  const encontrada = data.find((plantilla) => plantilla.name === nombre);
  return encontrada ? traducir(encontrada) : null;
}

export async function consultarPlantilla(kapso: Credenciales, plantillaMetaId: string, f: Fetch): Promise<RespuestaDeMeta> {
  try {
    return traducir(await llamarAKapso(
      kapso.llaveApi, `${rutaDePlantillas(kapso.wabaId)}/${plantillaMetaId}?fields=id,name,status,category,rejected_reason`,
      esquemaPlantilla, f,
    ));
  } catch (error) {
    if (!(error instanceof ErrorDeApp) || error.causa !== "kapso_404") throw error;
    return { plantillaMetaId, estado: "bloqueada", motivo: "Meta ya no tiene este mensaje.", categoria: null };
  }
}

const FORMATO: Record<TipoDePush, string> = {
  "image/jpeg": "IMAGE", "image/png": "IMAGE", "application/pdf": "DOCUMENT", "video/mp4": "VIDEO",
};

/** Meta exige un ejemplo de cada dato para revisar el mensaje. */
const EJEMPLOS: Record<VariableDePush, string> = {
  nombre: "Laura", closer: "Andrés", fecha: "lunes 12 de enero", hora: "3:00 p. m.",
  link: "https://zoom.us/j/1234567890", programa: "Programa de ejemplo",
};

/** Sube la muestra que Meta mira al revisar; el archivo real va en cada envío. */
async function subirMuestra(kapso: Credenciales, archivo: { url: string; tipoMime: TipoDePush }, f: Fetch): Promise<string> {
  const { data } = await llamarAKapso(
    kapso.llaveApi, "/platform/v1/whatsapp/media", z.object({ data: z.object({ target: z.object({ handle: z.string() }) }) }), f,
    {
      cuerpo: {
        media_ingest: {
          phone_number_id: kapso.phoneNumberId, source: archivo.url, delivery: "meta_resumable_asset", mime_type: archivo.tipoMime,
        },
      },
      mensajes: { 400: "Meta no aceptó el archivo de este mensaje.", 404: "Ese número no existe en este Kapso." },
    },
  );
  return data.target.handle;
}

export async function crearPlantilla(
  kapso: Credenciales,
  mensaje: { nombre: string; cuerpo: string; botones: BotonDePush[]; archivo: { url: string; tipoMime: TipoDePush } | null },
  f: Fetch,
): Promise<RespuestaDeMeta> {
  const { archivo, botones } = mensaje;
  const variables = variablesDe(mensaje.cuerpo) as VariableDePush[];
  const componentes = [
    ...(archivo ? [{
      type: "HEADER", format: FORMATO[archivo.tipoMime], example: { header_handle: [await subirMuestra(kapso, archivo, f)] },
    }] : []),
    {
      type: "BODY", text: mensaje.cuerpo,
      ...(variables.length > 0 && {
        example: { body_text_named_params: variables.map((nombre) => ({ param_name: nombre, example: EJEMPLOS[nombre] })) },
      }),
    },
    ...(botones.length > 0 ? [{
      type: "BUTTONS",
      buttons: botones.map((boton) => boton.accion === "link"
        ? { type: "URL", text: boton.texto, url: boton.url }
        : { type: "QUICK_REPLY", text: boton.texto }),
    }] : []),
  ];
  return traducir(await llamarAKapso(kapso.llaveApi, rutaDePlantillas(kapso.wabaId), esquemaPlantilla, f, {
    cuerpo: { name: mensaje.nombre, category: "UTILITY", language: "es", parameter_format: "NAMED", components: componentes },
    mensajes: { 400: "Meta no aceptó este mensaje. Suele pasar cuando su texto es igual al de otro de la misma cuenta." },
  }));
}
