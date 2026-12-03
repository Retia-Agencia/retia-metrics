import { noOcurrio, ocurrio } from "@/lib/deals/resultados-de-llamada";

export const TIPOS_DE_CITA = {
  primera: { nombre: "Primera" },
  setting: { nombre: "Setting" },
  reagenda: { nombre: "Reagenda" },
  seguimiento: { nombre: "Seguimiento" },
  sin_definir: { nombre: "Sin definir" },
} as const;

export type TipoDeCita = keyof typeof TIPOS_DE_CITA;

/** La primera cita de cada deal: lo que cuenta Agendadas de Pauta (D-20). */
export const TIPOS_DE_PRIMERA_CITA = ["primera", "setting"] as const satisfies readonly TipoDeCita[];
export type TipoDeCierre = TipoDeCita | "sin_llamada";

export const NOMBRE_DE_TIPO_DE_CIERRE: Record<TipoDeCierre, string> = {
  ...Object.fromEntries(Object.entries(TIPOS_DE_CITA).map(([tipo, ficha]) => [tipo, ficha.nombre])) as Record<TipoDeCita, string>,
  sin_llamada: "Sin llamada",
};

interface CitaParaTipar {
  id: string;
  dealId: string | null;
  setterUserId: string | null;
  resultado: string;
  fechaAgenda: Date | null;
  fechaLlamada: Date | null;
  createdAt: Date;
  anuladoEn: Date | null;
}

const instante = (cita: CitaParaTipar) => (cita.fechaAgenda ?? cita.fechaLlamada)?.getTime() ?? Number.POSITIVE_INFINITY;

/** Gemela en memoria de `crm_definicion.citas.tipo`: clasifica solo las citas vigentes de cada deal. */
export function tiposDeCitasDelDeal(citas: readonly CitaParaTipar[]): Map<string, TipoDeCita> {
  const vigentes = citas.filter((cita) => cita.anuladoEn === null);
  const porDeal = new Map<string, CitaParaTipar[]>();
  const resultado = new Map<string, TipoDeCita>();
  for (const cita of vigentes) {
    if (cita.dealId === null) {
      resultado.set(cita.id, "primera");
      continue;
    }
    porDeal.set(cita.dealId, [...(porDeal.get(cita.dealId) ?? []), cita]);
  }
  for (const citasDelDeal of porDeal.values()) {
    citasDelDeal.sort((a, b) => instante(a) - instante(b)
      || a.createdAt.getTime() - b.createdAt.getTime()
      || a.id.localeCompare(b.id));
    citasDelDeal.forEach((cita, indice) => {
      if (indice === 0) {
        resultado.set(cita.id, cita.setterUserId === null ? "primera" : "setting");
        return;
      }
      const anterior = citasDelDeal[indice - 1]!.resultado;
      resultado.set(cita.id, ocurrio(anterior) ? "seguimiento" : noOcurrio(anterior) ? "reagenda" : "sin_definir");
    });
  }
  return resultado;
}
