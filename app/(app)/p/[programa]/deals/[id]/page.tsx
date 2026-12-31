import { notFound } from "next/navigation";
import { paginaDeLecturaDeOperacion, programaDeOperacion } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esAdministrador, esDeSoloLectura, esRolValido, trabajaLeads, veTableroDelPrograma } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { aceptaAbono, ETAPAS_EN_ORDEN, NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { mapaDeTransiciones } from "@/lib/deals/mapa-transiciones";
import { puedeDecidirDuplicado, puedeRegistrarAbono, puedeRegistrarDevolucion, puedeTrabajarDeal } from "@/lib/deals/permiso";
import { puedeEscribirEnElLead } from "@/lib/leads/escribir-en-la-persona";
import { nombreDelDeal } from "@/lib/deals/nombre";
import { PageShell } from "@/components/page-shell";
import { enlaceConVuelta } from "@/lib/navegacion/volver";
import { TONO_DE_ETAPA } from "@/components/deals/etapa-tono";
import { FichaAcciones } from "@/components/deals/ficha/ficha-acciones";
import { FichaTransicion } from "@/components/deals/ficha/ficha-transicion";
import { FichaActividades } from "@/components/deals/ficha/ficha-actividades";
import { FichaCabecera } from "@/components/deals/ficha/ficha-cabecera";
import { FichaHistorial } from "@/components/deals/ficha/ficha-historial";
import { FichaLlamadas } from "@/components/deals/ficha/ficha-llamadas";
import { FichaPago } from "@/components/deals/ficha/ficha-pago";
import { FichaOrigen } from "@/components/deals/ficha/ficha-origen";
import { FichaPerfil } from "@/components/deals/ficha/ficha-perfil";
import { FichaLead } from "@/components/deals/ficha/ficha-lead";
import { ArchivosYNotas } from "@/components/leads/archivos-y-notas";
import { FichaAlertas } from "@/components/deals/ficha/ficha-alertas";
import { FichaCierre } from "@/components/deals/ficha/ficha-cierre";
import { FichaSkus } from "@/components/deals/ficha/ficha-skus";
import { requireSesionReal } from "@/lib/auth/guards";
import { marcarDealVisto } from "@/lib/deals/cambiar-dueno";
import { marcarNovedadesCalendlyDelDealVistas } from "@/lib/notificaciones-calendly/notificaciones";
import { hoyEnBogota } from "@/lib/format";
import { esIdOpaco } from "@/lib/identificadores";
import {
  escalonDeDeal,
  grupoDeCierre,
  NOMBRE_DE_ESCALON,
} from "@/lib/queries/escalera";
import { cargarDatosDeFichaDeDeal } from "@/lib/deals/ficha/cargar-datos";
import { rutaDelCatalogoDeSkus } from "@/lib/programas/rutas";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ programa: string; id: string }>; searchParams?: Promise<{ desde?: string }> };

/**
 * La ficha de un deal (ticket 074): todo lo de una oportunidad en una pantalla, para que el
 * closer la trabaje sin navegar. Misma guarda y mismo alcance que el Kanban:
 * `paginaDeLecturaDeOperacion`, `rolDeVista` y `programaDeOperacion`.
 *
 * Un deal inexistente, de OTRO programa o de un programa que la sesion no ve responde 404,
 * igual que un slug inexistente: no se filtra que el deal existe (ADR 0048).
 *
 * Lo que se muestra como boton es proyeccion (dueño o administrador); la reja de verdad esta
 * en las funciones de `lib/deals/`, que rechazan igual una peticion forjada.
 */
export default async function FichaDelDealPage({ params, searchParams }: Props) {
  const session = await paginaDeLecturaDeOperacion();

  const { programa: slug, id } = await params;
  const { desde } = (await searchParams) ?? {};
  const rol = await rolDeVista(session);
  const programa = await programaDeOperacion(session, rol, slug);
  if (!esIdOpaco(id) || !esRolValido(rol)) notFound();

  const datos = await cargarDatosDeFichaDeDeal(db, { programId: programa.id, dealId: id, session, rol });
  if (!datos) notFound();
  const { resultado: { ficha, actor }, opciones, alertas, hechosDeEscalera, lineas, skusActivos, anexos, devoluciones } = datos;
  const soloLectura = esDeSoloLectura({ rol, soloLectura: session.user.soloLectura });
  // Una vista suplantada no consume la señal de la persona real, y una cuenta de solo lectura no escribe ni al abrir. Para el dueño normal,
  // abrir esta ficha es exactamente el gesto que marca el Deal como visto.
  const real = await requireSesionReal();
  if (real.user.id === session.user.id && !soloLectura) {
    // 537: abrir la ficha también marca vistas las novedades de Calendly del usuario para este deal;
    // la novedad es del usuario, no del dueño, por eso no exige serlo.
    await Promise.all([
      ficha.owner?.id === session.user.id
        ? marcarDealVisto(db, {
            dealId: ficha.dealId,
            programId: programa.id,
            userId: session.user.id,
            etiqueta: ficha.lead.nombre ?? ficha.lead.email,
          })
        : Promise.resolve(),
      marcarNovedadesCalendlyDelDealVistas(db, { dealId: ficha.dealId, programId: programa.id, userId: session.user.id }),
    ]);
  }
  const sinCierreQueMostrar = !hechosDeEscalera.hechos.vendido
    && hechosDeEscalera.hechos.citasAtendidas.length === 0
    && !hechosDeEscalera.hechos.citaVencidaSinAtender;
  const ubicacionDeCierre = sinCierreQueMostrar
    ? null
    : escalonDeDeal(hechosDeEscalera.hechos, hechosDeEscalera.corteDias);

  // Sobre un deal anulado nadie escribe, ni desde una cuenta de solo lectura: se ve, marcado, y ya.
  const admiteCambios = !ficha.anulado && !soloLectura;
  const puedeTrabajar = admiteCambios && puedeTrabajarDeal(actor, { ownerUserId: ficha.owner?.id ?? null });
  // La cédula es de la persona, no del deal: la proyección usa este deal (el servidor mira todos los de la persona).
  // Un deal anulado no cuenta como deal del lead (el servidor solo mira los vigentes), así que no habilita.
  const puedeEscribir = !soloLectura && puedeEscribirEnElLead(actor, ficha.anulado ? [] : [{ ownerUserId: ficha.owner?.id ?? null }], true);
  // Un deal SIN dueño lo puede tomar un closer desde la ficha (ticket 229, A-138): el servidor
  // ya reclama solo en los tres gestos que lo toman (contacto, "Lo estoy trabajando" y Anotar),
  // así que la Transición los ofrece con un aviso. No ensancha `puedeTrabajar`: Acciones,
  // Llamadas y Facturación siguen pidiendo dueño (ocultas para el closer hasta que lo reclame).
  const sinDueno = admiteCambios && ficha.owner == null && trabajaLeads(actor);
  // Registrar llamadas y plata es trabajar el lead: el gerente administra pero no registra (ADR 0003).
  // La plata la responde `puedeRegistrarAbono`, la misma función que `registrarAbono` en el servidor.
  const puedeRegistrar = puedeTrabajar && trabajaLeads(actor);
  const puedeCobrar = admiteCambios && puedeRegistrarAbono(actor, { ownerUserId: ficha.owner?.id ?? null });
  const puedeDevolver = admiteCambios && puedeRegistrarDevolucion(actor, { ownerUserId: ficha.owner?.id ?? null });
  const cerrado = ficha.etapa === "ganado_completo" || ficha.etapa === "cierre_perdido";
  const nombre = nombreDelDeal({
    leadNombre: ficha.lead.nombre,
    leadEmail: ficha.lead.email,
    programaNombre: programa.nombre,
    cohorteCodigo: ficha.cohorte?.codigo ?? null,
  });

  // El origen de ESTA ficha, con su propio `desde`: lo heredan los enlaces de aqui al lead,
  // para que "Volver" desde el lead retroceda un paso (al origen del deal). `enlaceConVuelta`
  // es la unica via de pegar un `desde` (ticket 174).
  const origenDeEstaFicha = enlaceConVuelta(`/p/${programa.slug}/deals/${ficha.dealId}`, desde ?? "");

  return (
    <PageShell
      titulo={nombre}
      descripcion={`${programa.nombre} · Deal`}
      volver={{ desde, porDefecto: { href: `/p/${programa.slug}/deals`, etiqueta: "Deals" } }}
      acciones={
        <FichaAcciones ficha={ficha} opciones={opciones} puedeTrabajar={puedeTrabajar} administra={esAdministrador(rol)} />
      }
    >
      <div className="space-y-4">
        <FichaCabecera
          ficha={ficha}
          nombre={nombre}
          programaSlug={programa.slug}
          origen={origenDeEstaFicha}
          nombreDeEtapa={NOMBRE_DE_ETAPA}
          tonoDeEtapa={TONO_DE_ETAPA}
        />
        <div className="space-y-4">
          <FichaAlertas alertas={alertas} programaSlug={programa.slug} puedeGestionar={!soloLectura && puedeDecidirDuplicado({ id: session.user.id, rol }, ficha.owner?.id ?? null)} />
          <FichaTransicion
            ficha={ficha}
            opciones={opciones}
            mapa={mapaDeTransiciones()}
            ordenDeEtapas={ETAPAS_EN_ORDEN}
            nombreDeEtapa={NOMBRE_DE_ETAPA}
            tonoDeEtapa={TONO_DE_ETAPA}
            rutaDeLaFicha={`/p/${programa.slug}/deals/${ficha.dealId}`}
            puedeTrabajar={puedeTrabajar}
            puedeRegistrarAbono={puedeCobrar}
            sinDueno={sinDueno}
            alertas={alertas}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <div className="space-y-4">
            <FichaLead
              ficha={ficha}
              rutaDelLead={enlaceConVuelta(`/p/${programa.slug}/leads/${ficha.lead.id}`, origenDeEstaFicha)}
              puedeEscribir={puedeEscribir}
            />
            {anexos ? <ArchivosYNotas leadId={ficha.lead.id} slug={programa.slug} anexos={anexos} puedeEscribir={puedeEscribir} /> : null}
            <FichaOrigen ficha={ficha} />
            {ubicacionDeCierre ? (
              <FichaCierre
                grupo={grupoDeCierre(ubicacionDeCierre.escalon, ficha.etapa)}
                dias={ubicacionDeCierre.diasCitaAPago}
                nombreDelEscalon={NOMBRE_DE_ESCALON[ubicacionDeCierre.escalon]}
                hrefInfo={veTableroDelPrograma(rol) ? `/p/${encodeURIComponent(programa.slug)}/hub?seccion=comercial#como-cierra` : null}
              />
            ) : null}
            <FichaPerfil perfil={ficha.perfil} />
            <FichaHistorial
              dealId={ficha.dealId}
              log={ficha.log}
              puedeDeshacer={!soloLectura}
              destinosDeCorreccion={ficha.destinosDeCorreccion}
              nombreDeEtapa={NOMBRE_DE_ETAPA}
              tonoDeEtapa={TONO_DE_ETAPA}
            />
          </div>
          <div className="space-y-4">
            <FichaLlamadas
              llamadas={ficha.llamadas}
              dealId={ficha.dealId}
              etapa={ficha.etapa}
              pendiente={ficha.pendiente}
              opciones={opciones}
              puedeRegistrar={puedeRegistrar && !cerrado}
              puedeCompletar={puedeRegistrar}
            />
            <FichaActividades actividades={ficha.actividades} puedeRegistrar={puedeTrabajar} />
            <FichaSkus
              dealId={ficha.dealId}
              lineas={lineas}
              skus={skusActivos}
              puedeTrabajar={puedeTrabajar}
              rutaCatalogoSkus={rutaDelCatalogoDeSkus(rol, slug)}
            />
            <FichaPago
              ficha={ficha}
              opciones={opciones}
              puedeTrabajar={puedeTrabajar}
              puedeRegistrar={puedeCobrar}
              puedeDevolver={puedeDevolver}
              devoluciones={devoluciones}
              lineas={lineas}
              aceptaAbono={aceptaAbono(ficha.etapa)}
              hoy={hoyEnBogota()}
              nombreDeEtapa={NOMBRE_DE_ETAPA}
            />
          </div>
        </div>
      </div>
    </PageShell>
  );
}
