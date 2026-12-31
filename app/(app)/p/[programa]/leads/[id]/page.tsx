import { notFound } from "next/navigation";
import { paginaDeFichaDeLead, programaDeFichaDeLeadPorSlug } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esDeSoloLectura, esRolValido } from "@/lib/auth/roles";
import { esIdOpaco } from "@/lib/identificadores";
import { db } from "@/lib/db";
import { cargarDatosDeFichaDeLead } from "@/lib/leads/ficha/cargar-datos";
import { enlaceConVuelta } from "@/lib/navegacion/volver";
import { PageShell } from "@/components/page-shell";
import {
  AvisoOtrosProgramas,
  FichaLeadAbonos,
  FichaLeadCabecera,
  FichaLeadCompras,
  FichaLeadContactos,
  FichaLeadDeals,
  FichaLeadEnvios,
} from "@/components/leads/ficha-lead";
import { ArchivosYNotas } from "@/components/leads/archivos-y-notas";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ programa: string; id: string }>; searchParams?: Promise<{ desde?: string }> };

/**
 * La ficha del Lead (ticket 073): todos sus envios con lo que cambio entre uno y otro, sus
 * contactos con el envio del que llego cada uno, sus deals abiertos y cerrados, y el aviso si el
 * correo tambien es lead de otro programa (ticket 091). Reemplaza a
 * La ficha canónica vive aquí, dentro de la frontera del programa.
 *
 * Misma guarda y mismo alcance que la ficha del deal: un lead inexistente, de OTRO programa o
 * de un programa que la sesion no ve responde 404, igual que un slug inexistente (ADR 0048). La
 * URL lleva el id opaco del lead, nunca su correo (AGENTS.md). Solo lectura (ADR 0004).
 */
export default async function FichaDelLeadPage({ params, searchParams }: Props) {
  // ADR 0149: la abre quien opera (por rol o por «Opera como closer», en su programa operativo) y el
  // customer success por su rol, en la vista básica (`veSoloLoBasicoDelLead`).
  const session = await paginaDeFichaDeLead();

  const { programa: slug, id } = await params;
  const { desde } = (await searchParams) ?? {};
  const rol = await rolDeVista(session);
  const programa = await programaDeFichaDeLeadPorSlug(session, rol, slug);
  // Un id con otra forma es 404 sin tocar la base: un uuid invalido sobre una columna uuid
  // revienta en Postgres, y un 500 diria que algo existe.
  if (!esIdOpaco(id) || !esRolValido(rol)) notFound();

  const datos = await cargarDatosDeFichaDeLead(db, {
    programId: programa.id, leadId: id, userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser,
  });
  if (!datos) notFound();
  const { resultado: { ficha, basico }, otros, visibles, abonos, anexos, dealsQueAbre, dealsDeOtros } = datos;
  const soloLectura = esDeSoloLectura({ rol, soloLectura: session.user.soloLectura });
  const puedeEscribir = datos.puedeEscribir && !soloLectura;
  const puedeCorregir = datos.puedeCorregir && !soloLectura;

  // El aviso de otros programas (091): la funcion da el hecho; que se ve de cada programa lo
  // decide el alcance de ESTA sesion (ADR 0048). De un programa que no ve, solo que existe.
  const otrosVisibles = otros.filter((o) => visibles.has(o.programId));

  // El origen de ESTA ficha, con su propio `desde`: lo hereda el enlace de aqui al deal.
  const origenDeEstaFicha = enlaceConVuelta(`/p/${programa.slug}/leads/${ficha.id}`, desde ?? "");

  return (
    <PageShell
      titulo={ficha.nombre ?? ficha.email}
      descripcion={`${programa.nombre} · Lead`}
      volver={{
        desde,
        porDefecto: basico
          ? { href: `/p/${programa.slug}/students`, etiqueta: "Students" }
          : { href: `/p/${programa.slug}/leads`, etiqueta: "Leads" },
      }}
    >
      <div className="space-y-4">
        <AvisoOtrosProgramas visibles={otrosVisibles} ocultos={otros.length - otrosVisibles.length} />
        <FichaLeadCabecera ficha={ficha} puedeEscribir={puedeEscribir} puedeCorregir={puedeCorregir} />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <FichaLeadEnvios ficha={ficha} />
          <div className="space-y-4">
            {anexos ? <ArchivosYNotas leadId={ficha.id} slug={programa.slug} anexos={anexos} puedeEscribir={puedeEscribir} /> : null}
            <FichaLeadDeals ficha={ficha} slug={programa.slug} origen={origenDeEstaFicha} dealsQueAbre={dealsQueAbre} dealsDeOtros={dealsDeOtros} />
            <FichaLeadCompras ficha={ficha} slug={programa.slug} origen={origenDeEstaFicha} dealsQueAbre={dealsQueAbre} />
            {abonos.length > 0 ? <FichaLeadAbonos abonos={abonos} slug={programa.slug} /> : null}
            <FichaLeadContactos ficha={ficha} />
          </div>
        </div>
      </div>
    </PageShell>
  );
}
