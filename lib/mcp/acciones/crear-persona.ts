import { z } from "zod";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { buscarPersonaPorCorreoDeAlta, crearPersonaManual, type Actor, type ResultadoAltaManual } from "@/lib/mutations/personas";
import { trabajaLeadsEnMcp } from "./capacidad";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { huellaDeEstado } from "@/lib/db/huella";
import type { CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";

const argumentos = z.object({
  programa_id: z.string().uuid("Programa inválido."),
  correo: z.string().trim().max(320, "El correo es demasiado largo."),
  nombre: z.string().trim().max(120, "Máximo 120 caracteres.").optional(),
  telefono: z.string().trim().max(40, "Máximo 40 caracteres.").optional(),
}).strict();

interface Entrada extends ObjetivoAccionMcp {
  id: string;
  correo: string;
  nombre?: string;
  telefono?: string;
}

function escribir(db: Db, actor: Actor, objetivo: Entrada) {
  return crearPersonaManual(
    db,
    actor,
    { programId: objetivo.id, correo: objetivo.correo, nombre: objetivo.nombre || undefined, telefono: objetivo.telefono || undefined },
    { origen: "mcp" },
  );
}

export const crearPersonaMcp: AccionMcp<typeof argumentos, ResultadoAltaManual> = {
  clave: "crear_persona",
  titulo: "Crear persona",
  cuandoUsarla: "Cuando quien trabaja leads recibe a alguien que no pasó por el formulario (WhatsApp, masivos) y hay que darlo de alta en el programa. Solo crea la persona; el deal se abre con crear_deal. Si el correo ya existe en el programa no duplica: dice cuál es.",
  argumentos,
  ejemplo: { programa_id: "00000000-0000-4000-8000-000000000000", correo: "ana@ejemplo.com", nombre: "Ana Pérez" },
  puede: trabajaLeadsEnMcp,
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, correo: entrada.correo, nombre: entrada.nombre, telefono: entrada.telefono }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as Entrada;
    const existente = await buscarPersonaPorCorreoDeAlta(db, objetivo.id, objetivo.correo);
    const prueba = await ensayar(db, (tx) => escribir(tx, { id: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser, closerId: null }, objetivo));
    const yaExistia = prueba.ok && !prueba.resultado.creada;
    return {
      antes: existente ? { persona_existente: true, lead_id: existente.id } : { persona_existente: false },
      despues: prueba.ok && !yaExistia ? { persona_existente: true, entrada: "crm" } : null,
      sePuedeAplicar: prueba.ok && !yaExistia,
      razon: !prueba.ok
        ? prueba.razon
        : yaExistia
          ? "Ya existe una persona con ese correo en el programa: no se duplica. Usa su lead_id para abrirle un deal con crear_deal."
          : null,
      detalle: {
        resumen: yaExistia
          ? `${objetivo.correo} ya existe en el programa`
          : `crear la persona ${unir([objetivo.nombre, objetivo.correo, objetivo.telefono && `tel. ${objetivo.telefono}`], ", ")} en el programa`,
        ...(existente ? { lead_id: existente.id, nombre_existente: existente.nombre } : {}),
      },
    };
  },
  async huella(db, objetivo) {
    // Lo que puede cambiar entre la vista previa y el sí: que otra persona dé de alta el mismo correo.
    const existente = await buscarPersonaPorCorreoDeAlta(db, objetivo.id, (objetivo as Entrada).correo);
    return huellaDeEstado({ existente: existente?.id ?? null });
  },
  async aplicar(db, actor, base) {
    const resultado = await escribir(db, { id: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser, closerId: null }, base as Entrada);
    // La pantalla avisa "no se creó" y no escribe; aquí una confirmación no puede quedar como aplicada sin escribir.
    if (!resultado.creada) throw new ErrorDeApp("Ya existe una persona con ese correo en el programa: no se duplicó.", 409);
    return resultado;
  },
  creados: (resultado): CreadoMcp[] => [{ tipo: "persona", id: resultado.persona.id }],
  seDeshace: false,
  efectoExterno: false,
};
