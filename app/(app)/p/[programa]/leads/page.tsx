import { Enlace } from "@/components/enlace";
import { notFound } from "next/navigation";
import { LayoutList, Table2 } from "lucide-react";
import { paginaDeFichaDeLead, programaDeFichaDeLeadPorSlug } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esDeSoloLectura, esRolValido, veCedula, veSoloLoBasicoDelLead, veTodosLosDuenos } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import {
  CALIDADES_DE_LEAD,
  CAMPOS_DE_FECHA_DE_LEAD,
  DUPLICADOS_POR_PAGINA,
  LEADS_POR_PAGINA,
} from "@/lib/queries/leads";
import { fecha, fechaDeInstanteEnBogota, num } from "@/lib/format";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { FiltroFechaLista } from "@/components/filtro-fecha-lista";
import { etiquetaDeFecha } from "@/lib/periodo";
import { CLAVES_DE_FECHA_LISTA } from "@/lib/claves-de-fecha-lista";
import { BarraDeLista, ControlDeOrden } from "@/components/filtros/barra-de-lista";
import { BuscadorUrl } from "@/components/filtros/buscador-url";
import { OPCIONES_DE_ORDEN, type FiltroDeclarado } from "@/components/filtros/declaracion";
import { PageShell } from "@/components/page-shell";
import { PantallaFija, clasesDeZonaConScroll } from "@/components/layout/pantalla-fija";
import { Pestanas } from "@/components/layout/pestanas";
import { enlaceConVuelta, origenDeLaPagina } from "@/lib/navegacion/volver";
import { Card, CardContent } from "@/components/ui/card";
import { PosiblesDuplicados } from "@/components/leads/posibles-duplicados";
import { ListaLeads, type FilaLeadVista } from "@/components/leads/lista-leads";
import { cargarDatosDeLeads } from "@/lib/leads/cargar-datos";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ programa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function uno(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Las opciones del filtro de calidad (ADR 0069): lo que manda el formulario y la cubeta vacía. */
const CALIDADES = [
  { valor: "high", etiqueta: "High" },
  { valor: "mid", etiqueta: "Mid" },
  { valor: "low", etiqueta: "Low" },
  { valor: "sin_calidad", etiqueta: "Sin calidad" },
] as const satisfies readonly { valor: (typeof CALIDADES_DE_LEAD)[number]; etiqueta: string }[];

/** Las fechas que filtra la base de leads (ticket 141). */
const CAMPOS = [
  { valor: "creado", etiqueta: "Creado" },
  { valor: "ultimo_envio", etiqueta: "Último envío" },
] as const satisfies readonly { valor: (typeof CAMPOS_DE_FECHA_DE_LEAD)[number]; etiqueta: string }[];

/**
 * La tab Leads (ticket 072, ADR 0050): la base del programa, sobre todo lo que existe y todavía no
 * es una oportunidad. Filtros por hecho (deal, calidad, abandonó el formulario, posible duplicado,
 * fechas) y la lista de posibles duplicados con confirmar o separar.
 *
 * Los filtros, la vista y la búsqueda viajan en la URL. `q` es la única excepción de dato
 * personal permitida en un query string (ADR 0116). La abre quien abre la ficha de la persona (`abreFichaDeLead`): el
 * customer success por su rol, sin los posibles duplicados, que decide quien trabaja el deal.
 */
export default async function LeadsDelProgramaPage({ params, searchParams }: Props) {
  const session = await paginaDeFichaDeLead();
  const { programa: slug } = await params;
  const rol = await rolDeVista(session);
  const programa = await programaDeFichaDeLeadPorSlug(session, rol, slug);
  if (!esRolValido(rol)) notFound();

  const q = await searchParams;
  const pagina = Math.max(0, Number.parseInt(uno(q.pagina) ?? "0", 10) || 0);
  const paginaDup = Math.max(0, Number.parseInt(uno(q.pdup) ?? "0", 10) || 0);
  const vista = uno(q.vista) === "tabla" ? "tabla" : "tarjetas";
  const basico = veSoloLoBasicoDelLead({ rol, operaComoCloser: session.user.operaComoCloser });
  const seccion = !basico && uno(q.seccion) === "duplicados" ? "duplicados" : "leads";
  // El closer ve solo los duplicados de SUS deals (186); quien ve los deals de todos, los del programa.
  const veTodos = veTodosLosDuenos(rol);
  const soloLectura = esDeSoloLectura({ rol, soloLectura: session.user.soloLectura });
  const { filtro, filtroDeFecha, total, filas, duplicados, preguntasFormulario, respuestasPorLead } = await cargarDatosDeLeads(db, {
    programId: programa.id, busqueda: q, pagina, paginaDuplicados: paginaDup,
    duenoUserId: veTodos ? undefined : session.user.id, ocultarEnlaces: basico, sinCedula: !veCedula(rol),
  });

  const paginas = Math.max(1, Math.ceil(total / LEADS_POR_PAGINA));
  const paginasDup = Math.max(1, Math.ceil(duplicados.total / DUPLICADOS_POR_PAGINA));
  // El origen de ESTA lista (con sus filtros y pagina): lo heredan los enlaces al detalle,
  // para que "Volver" devuelva a la lista tal como estaba (ticket 174).
  const origen = origenDeLaPagina(`/p/${programa.slug}/leads`, q);
  const urlCon = (cambios: Record<string, string | null>) => {
    const u = new URLSearchParams();
    for (const [k, valor] of Object.entries(q)) {
      if (k in cambios) continue;
      if (Array.isArray(valor)) valor.forEach((v) => u.append(k, v));
      else if (valor) u.set(k, valor);
    }
    for (const [k, valor] of Object.entries(cambios)) if (valor) u.set(k, valor);
    const s = u.toString();
    return `/p/${programa.slug}/leads${s ? `?${s}` : ""}`;
  };
  const conPagina = (p: number) => {
    return urlCon({ pagina: p > 0 ? String(p) : null });
  };
  // Las filas, ya resueltas para la isla cliente (ticket 209): el nombre de etapa y las fechas se
  // formatean aquí porque `NOMBRE_DE_ETAPA` vive en un módulo que carga `lib/db` y no puede entrar
  // al bundle del cliente (AGENTS.md).
  const filasVista: FilaLeadVista[] = filas.map((f) => ({
    id: f.id,
    href: enlaceConVuelta(`/p/${programa.slug}/leads/${f.id}`, origen),
    nombre: f.nombre,
    email: f.email,
    telefono: f.telefono,
    leadQuality: f.leadQuality,
    leadValue: f.leadValue,
    tieneDeal: f.tieneDeal,
    soloParciales: f.soloParciales,
    correosSinConfirmar: f.correosSinConfirmar,
    etapaNombre: f.etapa ? NOMBRE_DE_ETAPA[f.etapa] : null,
    canal: f.canal,
    fechaTexto: f.fechaUltimaAplicacion ? fecha(fechaDeInstanteEnBogota(f.fechaUltimaAplicacion)) : null,
    aplicacionesTexto: num(f.numAplicaciones),
    numAplicaciones: f.numAplicaciones,
  }));
  // Los filtros declarados de Leads (ticket 202): el Deal va a la vista; Calidad,
  // Abandonó y Posible duplicado al popover "Filtros · n". La fecha es un compuesto
  // (campo + periodo) que la barra ubica a la vista. Los nombres de los parámetros NO
  // cambian (regla 5): un enlace viejo con `?deal=con&calidad=high` sigue filtrando.
  const filtrosLeads: FiltroDeclarado[] = [
    {
      tipo: "select",
      nombre: "deal",
      etiqueta: "Deal",
      opciones: [
        { value: "sin", label: "Sin deal" },
        { value: "con", label: "Con deal" },
      ],
    },
    {
      tipo: "select",
      nombre: "calidad",
      etiqueta: "Calidad",
      todos: "Todas",
      opciones: CALIDADES.map((c) => ({ value: c.valor, label: c.etiqueta })),
    },
    {
      tipo: "select",
      nombre: "abandono",
      etiqueta: "Abandonó el formulario",
      todos: "No",
      opciones: [{ value: "1", label: "Sí" }],
    },
    {
      tipo: "select",
      nombre: "duplicado",
      etiqueta: "Posible duplicado",
      todos: "No",
      opciones: [{ value: "1", label: "Sí" }],
    },
  ];
  const vistaToggle = (
    <div className="inline-flex rounded-full border bg-muted p-0.5 text-xs" role="group" aria-label="Vista de leads">
      <Enlace precarga="nunca"
        href={urlCon({ vista: null, pagina: null })}
        aria-current={vista === "tarjetas" ? "page" : undefined}
        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${vista === "tarjetas" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
      >
        <LayoutList aria-hidden className="size-3.5" /> Tarjetas
      </Enlace>
      <Enlace precarga="nunca"
        href={urlCon({ vista: "tabla", pagina: null })}
        aria-current={vista === "tabla" ? "page" : undefined}
        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${vista === "tabla" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
      >
        <Table2 aria-hidden className="size-3.5" /> Tabla
      </Enlace>
    </div>
  );
  return (
    <PageShell titulo={programa.nombre} descripcion="Leads" fija>
      <PantallaFija>
        <div className="shrink-0">
          <BarraDeLista
            total={total}
            sustantivo={{ singular: "lead", plural: "leads" }}
            filtros={filtrosLeads}
            buscador={<BuscadorUrl sinCedula={!veCedula(rol)} />}
            compuestosPopover={<FiltroFechaLista campos={CAMPOS} filtro={filtroDeFecha} />}
            clavesCompuestas={CLAVES_DE_FECHA_LISTA}
            compuestoActivo={etiquetaDeFecha(filtroDeFecha, CAMPOS)}
            orden={
              <ControlDeOrden
                nombre="orden"
                sentido="sentido"
                valor={`${filtro.orden!.campo}:${filtro.orden!.sentido}`}
                opciones={OPCIONES_DE_ORDEN}
              />
            }
            acciones={seccion === "leads" ? vistaToggle : null}
          />
        </div>

        <Pestanas
          activa={seccion}
          etiqueta="Sección de leads"
          grupos={[{
            pestanas: [
              {
                id: "leads",
                etiqueta: "Leads",
                total,
                descripcion: "Todas las personas que llegaron por el formulario o se crearon a mano.",
                href: urlCon({ seccion: null, pagina: null, pdup: null }),
              },
              ...(basico ? [] : [{
                id: "duplicados",
                etiqueta: "Posibles duplicados",
                total: duplicados.total,
                descripcion: "Personas que podrían ser la misma. Confirma si lo son o sepáralas.",
                href: urlCon({ seccion: "duplicados", pagina: null, pdup: null }),
              }]),
            ],
          }]}
        />

        {seccion === "leads" ? (
          <Card className="flex min-h-0 flex-1 flex-col">
            <CardContent className="flex min-h-0 flex-1 flex-col">
              <div className={clasesDeZonaConScroll("overflow-x-auto")}>
                <ListaLeads
                  vista={vista}
                  filas={filasVista}
                  preguntas={preguntasFormulario}
                  respuestasPorLead={respuestasPorLead}
                  userId={session.user.id}
                  programId={programa.id}
                />
              </div>
              {paginas > 1 ? (
                <nav className="flex shrink-0 items-center justify-between pt-3 text-sm" aria-label="Páginas">
                {pagina > 0 ? (
                  <Enlace precarga="nunca" href={conPagina(pagina - 1)} className="text-marca-texto underline-offset-2 hover:underline">
                    Anterior
                  </Enlace>
                ) : (
                  <span />
                )}
                <span className="text-xs text-muted-foreground">
                  Página <span className="cifra">{num(pagina + 1)}</span> de <span className="cifra">{num(paginas)}</span>
                </span>
                {pagina + 1 < paginas ? (
                  <Enlace precarga="nunca" href={conPagina(pagina + 1)} className="text-marca-texto underline-offset-2 hover:underline">
                    Siguiente
                  </Enlace>
                ) : (
                  <span />
                )}
                </nav>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <div className={clasesDeZonaConScroll()}>
            <PosiblesDuplicados
          filas={duplicados.filas.map((d) => ({
            contactoId: d.contactoId,
            leadId: d.leadId,
            nombreLead: d.nombreLead,
            correoPrincipal: d.correoPrincipal,
            correoSinConfirmar: d.correoSinConfirmar,
            telefonoEnComun: d.telefonoEnComun,
            puedeGestionar: !soloLectura && (veTodos || d.duenoUserId === session.user.id),
          }))}
          total={duplicados.total}
          slug={programa.slug}
          origen={origen}
          paginacion={{
            pagina: paginaDup,
            paginas: paginasDup,
            anteriorHref: paginaDup > 0 ? urlCon({ pdup: paginaDup > 1 ? String(paginaDup - 1) : null }) : null,
            siguienteHref: paginaDup + 1 < paginasDup ? urlCon({ pdup: String(paginaDup + 1) }) : null,
          }}
            />
          </div>
        )}
      </PantallaFija>
    </PageShell>
  );
}
