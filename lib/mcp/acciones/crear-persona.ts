import { z } from "zod";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { buscarPersonaPorCorreoDeAlta, crearPersonaManual, type Actor, type ResultadoAltaManual } from "@/lib/mutations/personas";
import { avisoParaVistaPrevia, buscarParecidos, type PersonaAComparar } from "@/lib/leads/parecidos";
import { trabajaLeadsEnMcp } from "./capacidad";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { huellaDeEstado } from "@/lib/db/huella";
import { programaDelPedido } from "./programa-del-pedido";
import type { CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

const argumentos = z.object({
  programa_id: programaDelPedido,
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

const personaDe = (objetivo: Entrada) =>
  ({ programId: objetivo.id, correo: objetivo.correo, nombre: objetivo.nombre || undefined, telefono: objetivo.telefono || undefined }) satisfies PersonaAComparar;

/** El sí a la vista previa confirma los parecidos que mostró; la huella ya garantizó que siguen siendo esos. */
async function escribir(db: Db, actor: Actor, objetivo: Entrada) {
  const persona = personaDe(objetivo);
  const parecidos = await buscarParecidos(db, persona);
  return crearPersonaManual(db, actor, { ...persona, parecidosVistos: parecidos.map((parecido) => parecido.leadId) }, { origen: "mcp" });
}

export const crearPersonaMcp: AccionMcp<typeof argumentos, ResultadoAltaManual> = {
  clave: "crear_persona",
  titulo: "Crear persona",
  cuandoUsarla: "Cuando quien trabaja leads recibe a alguien que no pasó por el formulario (WhatsApp, masivos) y hay que darlo de alta en el programa. Solo crea la persona; el deal se abre con crear_deal. Si el correo ya existe en el programa no duplica: dice cuál es. Si se parece a alguien del programa, la vista previa lo avisa: muéstraselo completo a la persona antes de su sí.",
  argumentos,
  ejemplo: { correo: "ana@ejemplo.com", nombre: "Ana Pérez" },
  puede: trabajaLeadsEnMcp,
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, correo: entrada.correo, nombre: entrada.nombre, telefono: entrada.telefono }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    const { nombre, correo } = objetivo as Entrada;
    return programa ? { programId: programa.id, nombre: nombre || correo, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as Entrada;
    const existente = await buscarPersonaPorCorreoDeAlta(db, objetivo.id, objetivo.correo);
    const prueba = await ensayar(db, (tx) => escribir(tx, { id: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser, closerId: null }, objetivo));
    const yaExistia = prueba.ok && !prueba.resultado.creada;
    const aviso = prueba.ok ? avisoParaVistaPrevia(prueba.resultado.parecidos) : null;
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
        ...(aviso ? { aviso } : {}),
      },
    };
  },
  async huella(db, objetivo) {
    // Lo que puede cambiar entre la vista previa y el sí: que otra persona dé de alta el mismo correo o uno parecido.
    const existente = await buscarPersonaPorCorreoDeAlta(db, objetivo.id, (objetivo as Entrada).correo);
    return huellaDeEstado({
      existente: existente?.id ?? null,
      parecidos: await buscarParecidos(db, personaDe(objetivo as Entrada)),
    });
  },
  async aplicar(db, actor, base) {
    const resultado = await escribir(db, { id: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser, closerId: null }, base as Entrada);
    // La pantalla avisa "no se creó" y no escribe; aquí una confirmación no puede quedar como aplicada sin escribir.
    if (!resultado.creada) throw new ErrorDeApp("Ya existe una persona con ese correo en el programa: no se duplicó.", 409);
    return resultado;
  },
  creados: (resultado): CreadoMcp[] => [{ tipo: "persona", id: resultado.persona.id }],
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
