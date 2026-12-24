import type { ArchivoDePush, MensajeDePush, PushVisible } from "@/lib/queries/pushes-del-programa";
import type { BotonDePush } from "@/lib/pushes/reglas";
import { enUnidades, saleAlInstante, UNIDADES, type EnvioDePush, type Unidad } from "@/lib/pushes/vocabulario";

/** Lo que hay escrito en el formulario: los números van como texto hasta guardar. */
export type Borrador = {
  nombre: string;
  momento: EnvioDePush["momento"];
  forma: "tiempo" | "hora";
  cantidad: string;
  unidad: Unidad;
  dias: string;
  hora: string;
  diasSemana: number[];
  confirmacion: NonNullable<EnvioDePush["confirmacion"]> | "";
  resultados: NonNullable<EnvioDePush["resultados"]>;
  freno: string;
  cuerpo: string;
  archivo: ArchivoDePush | null;
  tipoDeBotones: "ninguno" | "respuestas" | "link";
  confirmar: { puesto: boolean; texto: string };
  reagendar: { puesto: boolean; texto: string };
  links: { texto: string; url: string }[];
};

export type Cambiar = (cambios: Partial<Borrador>) => void;

const LINK_VACIO = { texto: "", url: "" };

export function borradorDe(push: PushVisible | null): Borrador {
  const { envio, mensaje } = push ?? {};
  const tiempo = envio?.minutos ? enUnidades(envio.minutos) : null;
  const botones = mensaje?.botones ?? [];
  const respuesta = (accion: "confirmar" | "reagendar", porDefecto: string) => {
    const boton = botones.find((otro) => otro.accion === accion);
    return { puesto: boton !== undefined, texto: boton?.texto ?? porDefecto };
  };
  const links = botones.flatMap((boton) => boton.accion === "link" ? [{ texto: boton.texto, url: boton.url }] : []);
  return {
    nombre: push?.nombre ?? "",
    momento: envio?.momento ?? "antes",
    forma: tiempo ? "tiempo" : "hora",
    cantidad: String(tiempo?.cantidad ?? 1),
    unidad: tiempo?.unidad ?? "horas",
    dias: String(envio?.dias ?? 1),
    hora: envio?.hora ?? "19:00",
    diasSemana: envio?.diasSemanaCita ?? [],
    confirmacion: envio?.confirmacion ?? "",
    resultados: envio?.resultados ?? [],
    freno: envio?.frenoHoras ? String(envio.frenoHoras) : "",
    cuerpo: mensaje?.cuerpo ?? "",
    archivo: mensaje?.archivo ?? null,
    tipoDeBotones: links.length > 0 ? "link" : botones.length > 0 ? "respuestas" : "ninguno",
    confirmar: respuesta("confirmar", "Confirmar"),
    reagendar: respuesta("reagendar", "Reagendar"),
    links: links.length > 0 ? links : [LINK_VACIO],
  };
}

/** Un filtro que el momento elegido no admite no se guarda, aunque haya quedado marcado antes de cambiarlo. */
export function envioDe(borrador: Borrador): EnvioDePush {
  const alInstante = saleAlInstante(borrador.momento);
  const porTiempo = !alInstante && borrador.forma === "tiempo";
  const porHora = !alInstante && borrador.forma === "hora";
  const { minutos } = UNIDADES.find(({ unidad }) => unidad === borrador.unidad)!;
  const { diasSemana, resultados } = borrador;
  return {
    momento: borrador.momento,
    minutos: porTiempo ? Number(borrador.cantidad) * minutos : null,
    dias: porHora ? Number(borrador.dias) : null,
    hora: porHora ? borrador.hora : null,
    diasSemanaCita: diasSemana.length > 0 && diasSemana.length < 7 ? diasSemana : null,
    confirmacion: alInstante ? null : borrador.confirmacion || null,
    resultados: borrador.momento === "despues" && resultados.length > 0 ? resultados : null,
    frenoHoras: borrador.freno ? Number(borrador.freno) : null,
  };
}

export function mensajeDe(borrador: Borrador): MensajeDePush {
  const respuestas = (["confirmar", "reagendar"] as const)
    .filter((accion) => borrador[accion].puesto).map((accion) => ({ accion, texto: borrador[accion].texto.trim() }));
  const botones: BotonDePush[] = borrador.tipoDeBotones === "respuestas" ? respuestas
    : borrador.tipoDeBotones === "link" ? borrador.links.map(({ texto, url }) => ({ accion: "link", texto: texto.trim(), url: url.trim() }))
      : [];
  return { cuerpo: borrador.cuerpo.trim(), archivo: borrador.archivo, botones };
}
