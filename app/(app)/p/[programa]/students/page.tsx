import { Enlace } from "@/components/enlace";
import { Fragment, type ReactNode } from "react";
import { Download } from "lucide-react";
import { notFound } from "next/navigation";
import { paginaConRol, programaDeTabOConfigurar } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { abreFichaDeDeal } from "@/lib/auth/alcance-deals";
import { esRolValido, puedeVerOperacion, ROLES_QUE_VEN_STUDENTS } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { ORDENES_STUDENTS } from "@/lib/queries/estudiantes";
import { cop, saldoEnUnaFrase, fecha, fechaDeInstanteEnBogota, hoyEnBogota, num, usd } from "@/lib/format";
import { PageShell } from "@/components/page-shell";
import { PantallaFija } from "@/components/layout/pantalla-fija";
import { enlaceConVuelta, origenDeLaPagina } from "@/lib/navegacion/volver";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { TONO_DE_ETAPA } from "@/components/deals/etapa-tono";
import { OnboardingCelda } from "@/components/deals/onboarding-celda";
import { puedeMarcarOnboarding } from "@/lib/deals/permiso";
import { faltaCedula } from "@/lib/leads/cedula";
import { BarraDeLista, ControlDeOrden } from "@/components/filtros/barra-de-lista";
import { BuscadorUrl } from "@/components/filtros/buscador-url";
import type { FiltroDeclarado } from "@/components/filtros/declaracion";
import { cargarDatosDeStudents } from "@/lib/students/cargar-datos";
import { PagosDeStudentCelda } from "@/components/deals/pagos-de-student";
import { copDeAbono, resumenMonetarioDeLinea, type VistaMonedaStudents } from "@/lib/students/moneda";
import { lineasDeStudents } from "@/lib/students/lineas-de-students";
import { cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";
import { totalesDeStudents } from "@/lib/queries/estudiantes-totales";
import { Pestanas } from "@/components/layout/pestanas";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ programa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * La tab Students (ticket 099): reemplaza las pestañas `Estudiantes <cohorte>` de las hojas.
 * Un estudiante es un deal vigente en Ganado Pago Parcial o Ganado Pagado Completo (ticket 063).
 * Sin filtros se ven todos los students del programa; SKU y ciclo se leen de sus líneas vendidas.
 *
 * Solo muestra y filtra: el onboarding se marca y la cohorte se cambia en la ficha del deal,
 * donde ya viven esas acciones con su reja (dueño o administrador). El alcance es el de Deals
 * (ADR 0048): un programa fuera del alcance de la sesión es 404.
 *
 * El customer success (ticket 145) entra aquí con las mismas columnas que ve un closer, en los
 * programas donde tiene membresía activa. Puede marcar/desmarcar el onboarding desde la celda
 * (`OnboardingCelda`) y abrir desde el nombre la ficha de la persona. «Opera como closer» no le cambia
 * eso: solo le suma el enlace al deal en las demás celdas de los students que puede abrir (ADR 0154).
 */
export default async function StudentsDelProgramaPage({ params, searchParams }: Props) {
  const session = await paginaConRol(...ROLES_QUE_VEN_STUDENTS);
  const { programa: slug } = await params;
  const rol = await rolDeVista(session);
  const programa = await programaDeTabOConfigurar(session.user.id, rol, slug);
  if (!esRolValido(rol)) notFound();

  // ¿La fila abre la ficha del deal? Se pregunta POR DEAL, con la misma regla que deja entrar a la
  // ficha (`abreFichaDeDeal`, ADR 0154): esta lista trae los students de todos los dueños y quien no
  // administra solo abre los suyos y los sin dueño. El nombre siempre abre algo: el deal, para quien
  // opera por su rol y lo puede abrir; si no, la ficha de la persona.
  const actor = { userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser };
  const operaPorRol = puedeVerOperacion(rol);

  const query = await searchParams;
  const { opcionesSku, ciclos, filtro, orden, filas, pagos, trmHoy, tasasPorDia } = await cargarDatosDeStudents(db, { programId: programa.id, busqueda: query });
  const moneda = query.moneda === "cop" ? "cop" : "usd";
  const modoTrm = moneda === "cop" && query.trm === "pago" ? "pago" : "hoy";
  const vistaMoneda: VistaMonedaStudents = { moneda, trm: modoTrm, trmHoy: trmHoy?.pesosPorDolar ?? null, tasasPorDia };
  const catalogoSku = opcionesSku.filter((opcion): opcion is typeof opcion & { id: string; codigo: string; slug: string; nombre: string } => opcion.id != null && opcion.codigo != null && opcion.slug != null && opcion.nombre != null);

  // El origen de ESTA lista para los enlaces al detalle (ticket 174).
  const origen = origenDeLaPagina(`/p/${programa.slug}/students`, query);

  const completos = filas.filter((f) => f.etapa === "ganado_completo").length;
  const sinOnboarding = filas.filter((f) => f.onboardedAt == null).length;
  const vencidos = filas.filter((f) => f.vencido != null).length;
  const filasPorSku = lineasDeStudents(filas, pagos, filtro);
  const filtrosStudents: FiltroDeclarado[] = [
    {
      tipo: "varias",
      nombre: "cohorte",
      etiqueta: "Cohorte",
      todos: "Todas",
      valorTodos: "todas",
      opciones: ciclos.map((c) => ({ value: c.id, label: c.codigo })),
    },
    {
      tipo: "select", nombre: "nombre_sku", etiqueta: "Nombre del SKU", todos: "Todos los nombres",
      opciones: [...new Map(catalogoSku.map((sku) => [sku.slug, { value: sku.slug, label: sku.nombre }])).values()],
    },
    {
      tipo: "select", nombre: "sku", etiqueta: "SKU", todos: "Todos los SKUs",
      opciones: catalogoSku.map((sku) => ({ value: sku.id, label: sku.codigo })),
    },
    {
      tipo: "select",
      nombre: "onboarding",
      etiqueta: "Onboarding",
      opciones: [
        { value: "no", label: "Sin onboarding" },
        { value: "si", label: "Con onboarding" },
      ],
    },
  ];
  const skuElegido = catalogoSku.find((sku) => sku.id === filtro.skuId);
  const nombreElegido = catalogoSku.find((sku) => sku.slug === filtro.nombreSku)?.nombre;
  const cohortesElegidas = cohortesDelFiltro(filtro.cicloId);
  const cicloElegido = cohortesElegidas.length > 0 ? ciclos.filter((ciclo) => cohortesElegidas.includes(ciclo.id)).map((ciclo) => ciclo.codigo).join(" + ") : undefined;
  const partesTitulo = [skuElegido?.nombre ?? nombreElegido, skuElegido?.cicloCodigo ?? cicloElegido].filter(Boolean);
  const titulo = partesTitulo.length > 0 ? partesTitulo.join(" · ") : "Todos los students";
  const lineasVisibles = filasPorSku.flatMap(({ student, linea }) => linea ? [{ ...linea, dealId: student.dealId }] : []);
  const idsLineasVisibles = new Set(lineasVisibles.map((linea) => linea.lineaId));
  const abonosVisibles = [...pagos.values()].flatMap((pago) => pago.abonos).filter((abono) => idsLineasVisibles.has(abono.lineaId));
  const totalesUsd = totalesDeStudents(lineasVisibles.map((linea) => ({
    saldo: {
      moneda: "USD",
      abonado: linea.abonadoUsd,
      saldo: linea.saldoUsd,
      sinSaldoPorque: linea.sinSaldoPorque,
    },
  })));
  const totalUsd = totalesUsd.porMoneda.find((total) => total.moneda === "USD")
    ?? { recaudado: 0, porCobrar: 0 };
  const abonosVigentes = abonosVisibles.filter((abono) => abono.anuladoEn == null);
  const pesosPorPago = abonosVigentes.map((abono) => copDeAbono(abono, vistaMoneda));
  const recaudadoCopPorPago = pesosPorPago.map((pesos) => pesos.valor);
  const hayPesosDelComprobante = abonosVigentes.some((abono) => abono.montoCop != null);
  const totales = moneda === "usd"
    ? totalUsd
    : {
        // Los pesos que dice un comprobante van tal cual en las dos vistas de TRM; el resto, a la TRM de la vista.
        recaudado: recaudadoCopPorPago.some((valor) => valor == null) ? null : recaudadoCopPorPago.reduce<number>((suma, valor) => suma + valor!, 0),
        porCobrar: vistaMoneda.trmHoy == null ? null : totalUsd.porCobrar * vistaMoneda.trmHoy,
      };
  const recaudadoAproximado = moneda === "cop" && totales.recaudado != null && pesosPorPago.some((pesos) => !pesos.real);
  const resumen = (
    <>
      <span>Completos <span className="cifra font-semibold text-foreground">{num(completos)}</span></span>
      <span>Sin onboarding <span className="cifra font-semibold text-foreground">{num(sinOnboarding)}</span></span>
      <span>En cartera vencida <span className="cifra font-semibold text-foreground">{num(vencidos)}</span></span>
    </>
  );
  return (
    <PageShell titulo={programa.nombre} descripcion="Students" fija>
      <PantallaFija>
        <div className="shrink-0">
          <BarraDeLista
            total={filas.length}
            sustantivo={{ singular: "estudiante", plural: "estudiantes" }}
            filtros={filtrosStudents}
            buscador={<BuscadorUrl />}
            clavesCompuestas={["q"]}
            orden={
              <ControlDeOrden
                nombre="orden"
                valor={orden}
                opciones={ORDENES_STUDENTS.map((o) => ({ value: o.value, label: o.label }))}
              />
            }
            resumen={<span className="flex flex-wrap items-center gap-x-4 gap-y-1">{resumen}</span>}
            acciones={
              <div className="flex flex-wrap items-center gap-2">
                <SelectorDeMoneda slug={programa.slug} query={query} moneda={moneda} modoTrm={modoTrm} />
                <DescargarStudents slug={programa.slug} query={query} />
              </div>
            }
          />
        </div>

        <Card className="flex min-h-0 flex-1 flex-col">
          <CardHeader className="shrink-0">
            <CardTitle className="text-base">
              {titulo}
            </CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-auto">
            {filasPorSku.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {catalogoSku.length === 0
                  ? "Este programa no tiene SKUs. Gerencia los crea en Programa → Ventas."
                  : partesTitulo.length > 0
                    ? `Nadie ha pagado ${titulo} todavía.`
                    : "No hay students con ventas en este programa."}
              </p>
            ) : (
              <table className="min-w-[80rem] w-full border-collapse whitespace-nowrap text-sm">
                <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-2 py-1.5 font-medium">Nombre</th>
                    <th className="px-2 py-1.5 font-medium">Cédula</th>
                    <th className="px-2 py-1.5 font-medium">Onboarding</th>
                    <th className="px-2 py-1.5 font-medium">Etapa</th>
                    <th className="px-2 py-1.5 font-medium">Cohorte</th>
                    <th className="px-2 py-1.5 font-medium">Closer</th>
                    <th className="px-2 py-1.5 font-medium">Saldo</th>
                    <th className="px-2 py-1.5 font-medium">Pagos</th>
                    <th className="px-2 py-1.5 font-medium">Vencimiento</th>
                  </tr>
                </thead>
                <tbody>
                {filasPorSku.map(({ student: f, linea, grupo, iniciaGrupo }) => {
                  const resumenLinea = linea ? resumenMonetarioDeLinea(linea, pagos.get(f.dealId)?.abonos.filter((a) => a.lineaId === linea.lineaId) ?? [], vistaMoneda) : null;
                  const saldo = linea?.sinSaldoPorque === "moneda_distinta"
                    ? "Moneda distinta"
                    : resumenLinea?.saldo.valor == null
                      ? (moneda === "cop" ? "COP sin TRM" : "USD sin definir")
                      : saldoEnUnaFrase(resumenLinea.saldo.valor, moneda === "cop" ? "COP" : "USD");
                  const hrefLead = enlaceConVuelta(`/p/${programa.slug}/leads/${f.leadId}`, origen);
                  const hrefDeal = abreFichaDeDeal(actor, { ownerUserId: f.ownerUserId })
                    ? enlaceConVuelta(`/p/${programa.slug}/deals/${f.dealId}`, origen)
                    : undefined;
                  const hrefNombre = operaPorRol ? hrefDeal ?? hrefLead : hrefLead;
                  return <Fragment key={linea?.lineaId ?? `sin-sku:${f.dealId}`}>
                    {iniciaGrupo ? <tr className="border-b bg-muted/60"><th className="px-2 py-2 text-left font-semibold" colSpan={9}>{grupo}</th></tr> : null}
                    <tr className={hrefDeal ? "cursor-pointer border-b hover:bg-muted/50" : "border-b hover:bg-muted/50"}>
                      <td>
                        <CeldaDeal href={hrefNombre} extra="font-medium text-marca-texto" title={f.email} enfocable>
                          {f.nombre ?? f.email}
                        </CeldaDeal>
                      </td>
                      <td>
                        <CeldaDeal href={hrefNombre} extra={f.cedula ? "cifra" : "text-muted-foreground"}>
                          {faltaCedula(f) ? <Badge variant="alerta">Falta</Badge> : f.cedula ?? "—"}
                        </CeldaDeal>
                      </td>
                      {/* Onboarding: el toggle es la ÚNICA acción del customer success (ticket
                          145), junto al nombre para que en celular no quede fuera de la pantalla
                          (A-114). La página proyecta por fila el mismo permiso del servidor. No va
                          dentro del Link: tiene sus propios botones. */}
                      <td className="px-2 py-1.5">
                        <OnboardingCelda
                          dealId={f.dealId}
                          fechaOnboarding={f.onboardedAt ? fecha(fechaDeInstanteEnBogota(f.onboardedAt)) : null}
                          puedeMarcar={puedeMarcarOnboarding(
                            actor,
                            { ownerUserId: f.ownerUserId },
                            true,
                          )}
                        />
                      </td>
                      <td>
                        <CeldaDeal href={hrefDeal}>
                          <Badge variant={TONO_DE_ETAPA[f.etapa]}>{NOMBRE_DE_ETAPA[f.etapa]}</Badge>
                        </CeldaDeal>
                      </td>
                      <td><CeldaDeal href={hrefDeal}>{linea?.cicloCodigo ?? "Sin cohorte"}</CeldaDeal></td>
                      <td>
                        <CeldaDeal href={hrefDeal}>{f.ownerNombre ?? (f.ownerUserId ? "Closer sin nombre" : "Sin dueño")}</CeldaDeal>
                      </td>
                      <td>
                        {/* Sin valor vendido el saldo es texto, no una cifra: con `cifra` se lee como un número roto (A-17). */}
                        <CeldaDeal
                          href={hrefDeal}
                          extra={resumenLinea?.saldo.valor != null ? "cifra whitespace-nowrap" : "text-muted-foreground"}
                        >
                          {saldo}
                        </CeldaDeal>
                      </td>
                      <td className="px-2 py-1.5">
                        {pagos.get(f.dealId) ? (
                          <PagosDeStudentCelda
                            nombre={f.nombre ?? f.email}
                            pagos={pagos.get(f.dealId)!}
                            slug={programa.slug}
                            lineaId={linea?.lineaId}
                            vista={vistaMoneda}
                          />
                        ) : null}
                      </td>
                      <td title={f.acuerdoPago ?? undefined}>
                        <CeldaDeal href={hrefDeal}>
                          {f.vencido ? (
                            <Badge variant="peligro">
                              Vencida el <span className="cifra">{fecha(f.vencido.fechaLimite)}</span> · <span className="cifra">{num(f.vencido.diasDeAtraso)}</span> días
                            </Badge>
                          ) : f.fechaLimitePago && f.etapa !== "ganado_completo" ? (
                            <span className="text-xs text-muted-foreground">
                              Límite <span className="cifra">{fecha(f.fechaLimitePago)}</span>
                            </span>
                          ) : (
                            "—"
                          )}
                        </CeldaDeal>
                      </td>
                    </tr>
                  </Fragment>;
                })}
                </tbody>
              </table>
            )}
          </CardContent>
          {filasPorSku.length > 0 ? (
            <CardFooter className="sticky bottom-0 z-10 shrink-0 flex-col items-stretch gap-1 bg-card text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1">
                  <span>
                    Recaudado{" "}
                    <span className="cifra whitespace-nowrap font-semibold text-foreground">
                      {recaudadoAproximado ? "aprox. " : ""}{formatearTotalStudents(totales.recaudado, vistaMoneda)}
                    </span>
                  </span>
                  <span>
                    Por cobrar{" "}
                    <span className="cifra whitespace-nowrap font-semibold text-foreground">
                      {formatearTotalStudents(totales.porCobrar, vistaMoneda)}
                    </span>
                  </span>
                </div>
              {totalesUsd.sinValorVendido > 0 ? <p className="text-right">{num(totalesUsd.sinValorVendido)} sin valor vendido</p> : null}
              {moneda === "cop" ? <p className="text-right">{etiquetaTrm(trmHoy, modoTrm, hayPesosDelComprobante)}</p> : null}
            </CardFooter>
          ) : null}
        </Card>
      </PantallaFija>
    </PageShell>
  );
}

function SelectorDeMoneda({ slug, query, moneda, modoTrm }: {
  slug: string;
  query: Record<string, string | string[] | undefined>;
  moneda: "usd" | "cop";
  modoTrm: "hoy" | "pago";
}) {
  return <div className="flex flex-wrap items-center gap-2">
    <Pestanas
      etiqueta="Moneda"
      activa={moneda}
      grupos={[{ titulo: "Ver en", pestanas: [
        { id: "usd", etiqueta: "USD", descripcion: "Cifras en dólares", href: urlDeStudents(slug, query, { moneda: null, trm: null }) },
        { id: "cop", etiqueta: "COP", descripcion: "Cifras en pesos colombianos a la TRM; los pagos con los pesos del comprobante van sin convertir", href: urlDeStudents(slug, query, { moneda: "cop", trm: null }) },
      ] }]}
    />
    {moneda === "cop" ? <Pestanas
      etiqueta="TRM"
      activa={modoTrm}
      grupos={[{ titulo: "TRM", pestanas: [
        { id: "hoy", etiqueta: "Hoy", descripcion: "TRM vigente hoy", href: urlDeStudents(slug, query, { moneda: "cop", trm: null }) },
        { id: "pago", etiqueta: "Del día del pago", descripcion: "Cada abono a la TRM del día en que se pagó", href: urlDeStudents(slug, query, { moneda: "cop", trm: "pago" }) },
      ] }]}
    /> : null}
  </div>;
}

/**
 * "Descargar" (ticket 518): un enlace plano (no navegación del cliente) a la ruta CSV con la
 * query actual, para que el archivo traiga las mismas filas que la tabla. La moneda y la TRM
 * no viajan: el archivo es siempre en USD.
 */
function DescargarStudents({ slug, query }: { slug: string; query: Record<string, string | string[] | undefined> }) {
  const params = new URLSearchParams(urlDeStudents(slug, query, { moneda: null, trm: null }).split("?")[1] ?? "");
  const cadena = params.toString();
  return (
    <a
      href={`/p/${encodeURIComponent(slug)}/students/descargar.csv${cadena ? `?${cadena}` : ""}`}
      download
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <Download className="size-4" aria-hidden />
      Descargar
    </a>
  );
}

function urlDeStudents(
  slug: string,
  query: Record<string, string | string[] | undefined>,
  cambios: Record<string, string | null>,
) {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries(query)) {
    for (const item of Array.isArray(valor) ? valor : valor == null ? [] : [valor]) params.append(clave, item);
  }
  for (const [clave, valor] of Object.entries(cambios)) {
    if (valor == null) params.delete(clave);
    else params.set(clave, valor);
  }
  const cadena = params.toString();
  return `/p/${slug}/students${cadena ? `?${cadena}` : ""}`;
}

function formatearTotalStudents(valor: number | null, vista: VistaMonedaStudents) {
  if (vista.moneda === "usd") return valor == null ? "USD sin definir" : usd(valor);
  return valor == null ? "COP sin TRM" : cop(valor);
}

function etiquetaTrm(
  trm: { pesosPorDolar: number; vigenteDesde: string; cubreHoy: boolean } | null,
  modo: "hoy" | "pago",
  hayPesosDelComprobante: boolean,
) {
  if (!trm) return "COP sin TRM";
  const sinConvertir = hayPesosDelComprobante ? " Los pagos con los pesos del comprobante van sin convertir." : "";
  if (modo === "pago") return (trm.cubreHoy
    ? `Recaudado a la TRM de cada pago; Por cobrar a TRM ${num(trm.pesosPorDolar, 2)} vigente hoy, ${fecha(hoyEnBogota())}.`
    : `Recaudado a la TRM de cada pago; Por cobrar a TRM ${num(trm.pesosPorDolar, 2)} publicada el ${fecha(trm.vigenteDesde)}.`) + sinConvertir;
  return (trm.cubreHoy
    ? `COP a TRM ${num(trm.pesosPorDolar, 2)} vigente hoy, ${fecha(hoyEnBogota())} (Superintendencia Financiera).`
    : `COP a TRM ${num(trm.pesosPorDolar, 2)} publicada el ${fecha(trm.vigenteDesde)} (Superintendencia Financiera).`) + sinConvertir;
}

/**
 * Una celda de la fila de un estudiante: enlace si recibe `href`, texto plano si no. A dónde lleva
 * cada una lo decide la página, por deal, en el servidor.
 */
function CeldaDeal({
  href,
  children,
  extra = "",
  title,
  enfocable = false,
}: {
  /** La celda del nombre es el enlace que recibe el foco del teclado; las demás no (una parada por fila). */
  enfocable?: boolean;
  href?: string;
  children: ReactNode;
  extra?: string;
  title?: string;
}) {
  const clase = `block px-2 py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${extra}`.trim();
  if (href) {
    return (
      <Enlace precarga="al-pasar" href={href} tabIndex={enfocable ? undefined : -1} className={clase} title={title}>
        {children}
      </Enlace>
    );
  }
  return (
    <div className={clase} title={title}>
      {children}
    </div>
  );
}
