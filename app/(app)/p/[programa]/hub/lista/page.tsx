import { Enlace } from "@/components/enlace";
import { notFound } from "next/navigation";
import { z } from "zod";
import { paginaConCapacidad, programaDeTabOConfigurar } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { alcanceDeDealsDeRol } from "@/lib/auth/alcance-deals";
import { esAdministrador, veEquipoComercial, veLeadsDePauta } from "@/lib/auth/roles";
import { nombreDeEtapa, urlDeLista } from "@/lib/queries/vista-metrica";
import { capacidadParaMetrica, esListaDeVentas, METRICAS_FOTO_DE_HOY, proyectarListaSegunRol, sinCloserDe, TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { esMetricaDeEmbudo, METRICAS_DE_EMBUDO_SIN_PERIODO } from "@/lib/queries/embudo-con-filas";
import { NOMBRE_DE_AREA } from "@/lib/atribucion/canal";
import { NOMBRE_DE_ESCALON } from "@/lib/queries/escalera";
import { camposDeFiltrosDeLista, combinacionDeFiltrosValida, entradaDeLaUrl, listaDeTablaAdmiteCorte, listaDelEmbudoComercialAdmiteCorte, METRICAS_DE_LISTA, normalizarFiltrosDeOrigen, tipoDeLista } from "@/lib/queries/filtros-de-lista";
import { fecha, fechaHoraEnBogota, hoyEnBogota, monto, num } from "@/lib/format";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { PageShell } from "@/components/page-shell";
import { enlaceConVuelta, origenDeLaPagina } from "@/lib/navegacion/volver";
import { TITULOS_DE_LISTA } from "@/lib/vocabulario-metricas";
import { CabeceraDeImporte, CabecerasDeVentas, CeldaDeImporte, CeldasDeVentas, PieDeVentas } from "@/components/dashboard/dinero-de-ventas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { cargarDatosDeListaDelPrograma } from "@/lib/hub-programa/lista/cargar-datos";
import { filtrosDeSkuDeLaUrl } from "@/lib/queries/filtros-de-sku";
import { TIPOS_DE_CITA } from "@/lib/deals/tipo-de-cita";
import { cohortesDeLaUrl } from "@/lib/queries/cohorte-del-hub";
import { cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";
import { nombreDeCanalDelHub } from "@/lib/queries/resolver-filtros";
import { TRAMOS_POR_COBRAR } from "@/lib/queries/cartera";
import { TRAMOS_DE_COMPROMISO } from "@/lib/queries/compromisos-verbales";
import { TRAMOS_VENCIDOS } from "@/components/hub/graficas-del-hub";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ programa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const esquema = z.object({
  metrica: z.enum(METRICAS_DE_LISTA),
  ...camposDeFiltrosDeLista,
  cohorte: z.unknown().optional().transform(cohortesDeLaUrl),
  pagina: z.string().regex(/^[1-9][0-9]{0,6}$/).transform(Number).pipe(z.number().max(1_000_000)).optional(),
});

function enlaceCsv(slug: string, busqueda: Record<string, string | string[] | undefined>, forma: "leads" | "traza") {
  const query = new URLSearchParams();
  for (const [llave, valor] of Object.entries(busqueda)) {
    if (llave === "pagina" || valor === undefined) continue;
    if (Array.isArray(valor)) valor.forEach((item) => query.append(llave, item));
    else query.set(llave, valor);
  }
  query.set("forma", forma);
  return `/p/${encodeURIComponent(slug)}/hub/lista.csv?${query.toString()}`;
}

const titulos = TITULOS_DE_LISTA;

/** El tono de la antigüedad (GC-35): de lo más nuevo a lo más viejo, con los tonos de Tinta. */
const TONO_DE_ANTIGUEDAD = {
  "0-7": "neutro",
  "8-30": "info",
  "31-90": "alerta",
  ">90": "peligro",
} as const;

function tonoDeAntiguedad(bucket: string) {
  return TONO_DE_ANTIGUEDAD[bucket as keyof typeof TONO_DE_ANTIGUEDAD] ?? "neutro";
}

/** Los tramos de las dos fotos de plata por perseguir, por su nombre: es lo que cada fila trae en `bucket`. */
const TRAMO_POR_NOMBRE = new Map<string, string>([...TRAMOS_DE_COMPROMISO, ...TRAMOS_POR_COBRAR].map((tramo) => [tramo.nombre, tramo.clave]));

export default async function ListaDeCifraPage({ params, searchParams }: Props) {
  // Las listas comerciales siguen reservadas a quien administra. Las cifras de Pauta y Origen
  // abren con la capacidad del tablero; su proyección conserva lead y etapa, pero no el contexto
  // comercial para quien no ve el equipo. Por capacidad, nunca `rol === "..."`.
  const busqueda = await searchParams;
  const filtrosDeSku = filtrosDeSkuDeLaUrl(busqueda);
  const validado = esquema.safeParse(busqueda);
  if (!validado.success) notFound();
  const { tieneOrigen, esListaDePauta, esListaDeOrigen } = tipoDeLista(validado.data);
  const capacidad = capacidadParaMetrica({ metrica: validado.data.metrica, tieneOrigen });
  const session = await paginaConCapacidad(capacidad);
  const { programa: slug } = await params;
  const rol = await rolDeVista(session);
  const esAdmin = esAdministrador(rol);
  const veEquipo = veEquipoComercial(rol);
  const veLeads = veLeadsDePauta(rol);
  const programa = await programaDeTabOConfigurar(session.user.id, rol, slug);
  const { metrica, moneda, cohorte, origen: origenDeal, tipo_de_cita: tipoDeCita, confirmacion, etapa, antiguedad, tramo, pagina = 1, resultado, categoria, tipo, area, orden, escalon, grupo, calidad, pago, nivel, id, paso } = validado.data;
  const { source: sourceNormalizado, medium: mediumNormalizado, canal: canalNormalizado, campaign: campaignNormalizado } = normalizarFiltrosDeOrigen(validado.data);
  if (!combinacionDeFiltrosValida(validado.data, { esAdmin })) notFound();
  const vista = await cargarDatosDeListaDelPrograma(db, {
    ...entradaDeLaUrl(validado.data, busqueda),
    programId: programa.id,
    busqueda,
    hoy: hoyEnBogota(),
    pagina,
    alcanceDelRol: alcanceDeDealsDeRol(rol, session.user.id),
  });
  if (!vista) notFound();
  const { periodo, claveCloser } = vista;
  const soloCupo = validado.data.cupo === "ocupa";
  const conVentas = esListaDeVentas(metrica, { escalon, grupo, pago });
  const esListaDeLlamadas = (["agendas", "citas_debidas", "citas_sin_marcar", "shows"] as const).includes(metrica as never);
  const lista = proyectarListaSegunRol(vista.lista, {
    rol, metrica, esListaDePauta, esListaDeOrigen,
  });
  const desde = typeof busqueda.desde === "string" ? busqueda.desde : undefined;
  const enlace = urlDeLista({
    slug,
    metrica,
    periodo,
    origen: desde ?? `/p/${slug}/hub`,
    claveCloser,
    moneda,
    cohorteId: cohorte,
    ...filtrosDeSku,
    soloCupo,
    origenDeal,
    tipoDeCita,
    confirmacion,
    tramo,
    subconjunto: { etapa, antiguedad },
    filtrosDeOrigen: { source: sourceNormalizado, medium: mediumNormalizado, campaign: campaignNormalizado, resultado, categoria, tipo, area, canal: canalNormalizado },
    escalera: { escalon, grupo, calidad, pago },
    pauta: nivel && paso ? { nivel, id, paso } : undefined,
  });
  // Las banderas del Pulso (191) y los abiertos del embudo son una foto de hoy:
  // el periodo no los acota.
  const sinPeriodo = (METRICAS_FOTO_DE_HOY as readonly string[]).includes(metrica)
    || (METRICAS_DE_EMBUDO_SIN_PERIODO as readonly string[]).includes(metrica);
  const esFotoDeTramos = metrica === "compromisos_verbales" || metrica === "por_cobrar_hoy";
  const tramoActivo = tramo ? [...TRAMOS_DE_COMPROMISO, ...TRAMOS_POR_COBRAR].find((opcion) => opcion.clave === tramo)?.nombre : undefined;
  const subtitulo = etapa ? (etapa === "vendido" ? "Vendido" : nombreDeEtapa(etapa)) : antiguedad ? `${antiguedad} días` : escalon ? (escalon === "ventas" ? "Ventas" : escalon === "despues" ? "Pagaron después" : escalon === "cita_sin_resultado" ? "Con la cita pasada sin resultado" : NOMBRE_DE_ESCALON[escalon]) : null;
  // El `desde` de donde se abrió esta lista (ticket 174, 197): va al "Volver" de la
  // cabecera y se conserva en los enlaces de paginación, siempre por `enlaceConVuelta`.
  const corteQuery = (esListaDePauta || listaDeTablaAdmiteCorte(metrica, area) || listaDelEmbudoComercialAdmiteCorte(metrica)) && typeof busqueda.corte === "string" && typeof busqueda.corte_id === "string"
    ? `&${new URLSearchParams({ corte: busqueda.corte, corte_id: busqueda.corte_id })}` : "";
  const enlaceDePagina = (orden ? `${enlace}&orden=${orden}` : enlace) + corteQuery;
  const enlaceOrdenado = (campo: "envio" | "actividad") => `${enlace}&orden=${campo}`;
  // La etiqueta visible del closer filtrado sale de los grupos (nunca la clave
  // interna, que puede ser un uuid o `historico:...`): todas las filas del filtro
  // comparten closer. Sin filtro, "Todos los closers".
  const etiquetaCloser = claveCloser
    ? (lista.grupos.find((g) => g.closer)?.closer ?? sinCloserDe(metrica))
    : "Todos los closers";
  // El origen de ESTA lista para "Ver deal" (ticket 174).
  const origen = origenDeLaPagina(`/p/${slug}/hub/lista`, busqueda);
  return (
    <PageShell
      titulo={titulos[metrica]}
      descripcion={programa.nombre}
      volver={{ desde, porDefecto: { href: `/p/${slug}/hub`, etiqueta: "Hub" } }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{programa.nombre}</Badge>
          <Badge variant="secondary">{titulos[metrica]}</Badge>
          {subtitulo ? <Badge variant="secondary">{subtitulo}</Badge> : null}
          {sinPeriodo ? (
            <Badge variant="secondary">Foto de hoy, sin periodo</Badge>
          ) : (
            <>
              <Badge variant="secondary">Periodo: {fecha(periodo.a.desde)} a {fecha(periodo.a.hasta)}</Badge>
              {periodo.b ? <Badge variant="secondary">Comparación: {fecha(periodo.b.desde)} a {fecha(periodo.b.hasta)}</Badge> : null}
            </>
          )}
          <Badge variant="secondary">{etiquetaCloser}</Badge>
          {moneda ? <Badge variant="secondary">{moneda}</Badge> : null}
          {cohorte ? <Badge variant="secondary">{cohortesDelFiltro(cohorte).length > 1 ? "Cohortes filtradas" : "Cohorte filtrada"}</Badge> : null}
          {soloCupo ? <Badge variant="secondary">Solo los que ocupan un cupo</Badge> : null}
          {area ? <Badge variant="secondary">Área: {NOMBRE_DE_AREA[area]}</Badge> : null}
          {tramoActivo ? <Badge variant={TRAMOS_VENCIDOS.has(tramo!) ? "peligro" : "secondary"}>Tramo: {tramoActivo}</Badge> : null}
          {canalNormalizado !== undefined ? <Badge variant="secondary">Canal: {nombreDeCanalDelHub(canalNormalizado)}</Badge> : null}
          {corteQuery ? <Badge variant="secondary">{busqueda.corte === "campana" ? "Campaña del corte" : busqueda.corte === "anuncio" ? "Anuncio del corte" : "Corte de pauta"}</Badge> : null}
          {calidad ? <Badge variant="secondary">Calidad: {calidad}</Badge> : null}
          {resultado ? <Badge variant="secondary">{`Resultado: ${ETIQUETA_DE_RESULTADO[resultado === "no_show" ? "no_show" : "show"]}`}</Badge> : null}
          {pago ? <Badge variant="secondary">{pago === "completo" ? "Pago completo" : "Pago parcial"}</Badge> : null}
          {sourceNormalizado !== undefined || mediumNormalizado !== undefined ? (
            <Badge variant="secondary">Origen: {sourceNormalizado ?? "—"} / {mediumNormalizado ?? "—"}</Badge>
          ) : null}
          {campaignNormalizado !== undefined ? <Badge variant="secondary">Campaña: {campaignNormalizado ?? "—"}</Badge> : null}
          {tipo ? <Badge variant="secondary">{tipo === "parcial" ? "Solo parciales" : "Solo completos"}</Badge> : null}
          {tipoDeCita ? <Badge variant="secondary">Tipo de cita: {TIPOS_DE_CITA[tipoDeCita].nombre}</Badge> : null}
          {confirmacion ? <Badge variant="secondary">Solo confirmadas</Badge> : null}
          {categoria ? <Badge variant="secondary">{categoria === "sin_utm" ? "Sin UTM" : categoria === "macro" ? "Plantilla sin completar" : categoria === "con_utm" ? "Con UTM" : "Pieza desconocida"}</Badge> : null}
          <Button variant="outline" nativeButton={false} render={<a href={enlaceCsv(slug, busqueda, "leads")} />}>Descargar leads</Button>
          <Button variant="outline" nativeButton={false} render={<a href={enlaceCsv(slug, busqueda, "traza")} />}>Descargar historia</Button>
        </div>
        {periodo.aviso ? <p role="status" className="text-sm text-muted-foreground">{periodo.aviso}</p> : null}
        <p className="cifra">{lista.disponible ? num(lista.subtotal.cantidad) : "—"} {metrica === "no_agendaron" ? "personas" : "registros"}</p>
        {conVentas ? null : lista.subtotal.caja.map((c) => <p className="cifra" key={c.moneda}>{monto(c.total, c.moneda)}</p>)}
        {lista.sinSaldoCalculable ? <p className="text-sm">
          Aparte, <span className="cifra">{num(lista.sinSaldoCalculable)}</span> deals en Abonado no tienen saldo calculable (sin valor vendido o con abonos en otra moneda): no suman en el total ni cuentan como cero.
        </p> : null}
        {conVentas ? <p className="text-sm text-muted-foreground">Vendido, Recaudado y Por cobrar de {soloCupo ? "estos cupos; los SKUs que no ocupan cupo, como un 1:1, no están" : "estas ventas"}. Lo recaudado es a hoy, sin importar cuándo se abonó.</p> : null}
        <p className="text-sm text-muted-foreground">
          Más antiguos primero. Antigüedad en días calendario de Bogotá; fechas futuras: 0 días.
          {esMetricaDeEmbudo(metrica) ? " En el embudo por etapas, la fecha es la entrada del deal al embudo." : null}
          {metrica === "escalera" ? " En la escalera, la fecha es la de la venta (escalones 1 a 4) o la de creación del deal (5 a 7)." : null}
        </p>
        <Card>
          <CardContent className="overflow-x-auto pt-4">
            {lista.filas.length === 0 ? <p>No hay filas en esta página para los filtros elegidos.</p> : (
              esListaDeLlamadas ? <table className="w-full min-w-[40rem] text-sm [&_th]:pb-2 [&_th]:pr-3 [&_td]:pr-3">
                <thead><tr className="text-left"><th>Persona</th><th>Closer</th><th>Hora</th><th>Resultado</th></tr></thead>
                <tbody className="divide-y">
                  {lista.filas.map((fila) => <tr key={fila.id}>
                    <td className="py-3">{fila.persona ? <Enlace precarga="al-pasar" className="underline underline-offset-2" href={enlaceConVuelta(fila.dealId ? `/p/${encodeURIComponent(slug)}/deals/${fila.dealId}` : `/p/${encodeURIComponent(slug)}/leads/${fila.persona.leadId}`, origen)}>{fila.persona.nombre ?? "Sin nombre"}</Enlace> : "Sin nombre"}</td>
                    <td>{fila.closer || sinCloserDe(metrica)}</td>
                    <td className="cifra">{fila.citaEn ? fechaHoraEnBogota(fila.citaEn) : fecha(fila.fecha)}</td>
                    <td>{fila.resultado ? ETIQUETA_DE_RESULTADO[fila.resultado as keyof typeof ETIQUETA_DE_RESULTADO] ?? fila.resultado : "Sin resultado"}</td>
                  </tr>)}
                </tbody>
              </table> : <table className="w-full min-w-[40rem] text-sm [&_th]:pb-2 [&_th]:pr-3 [&_td]:pr-3">
                <thead><tr className="text-left">{(veEquipo || (veLeads && (esListaDePauta || esListaDeOrigen))) ? <th>Persona</th> : null}{veEquipo ? <th>Closer</th> : null}<th>Etapa</th><th>{metrica === "no_agendaron" ? <Enlace precarga="nunca" className="underline underline-offset-2" href={enlaceOrdenado("envio")}>Fecha de envío</Enlace> : "Fecha"}</th><th>{esFotoDeTramos ? "Tramo" : "Días"}</th>{metrica === "no_agendaron" ? <th><Enlace precarga="nunca" className="underline underline-offset-2" href={enlaceOrdenado("actividad")}>Última actividad</Enlace></th> : conVentas ? <CabecerasDeVentas /> : <CabeceraDeImporte metrica={metrica} />}{veEquipo ? <th>Deal</th> : null}</tr></thead>
                <tbody className="divide-y">
                  {lista.filas.map((fila) => (
                    <tr key={fila.id}>
                      {(veEquipo || (veLeads && (esListaDePauta || esListaDeOrigen))) ? <td className="py-3">{fila.persona ? (veEquipo ? <Enlace precarga="al-pasar" className="underline underline-offset-2" href={enlaceConVuelta(fila.dealId ? `/p/${encodeURIComponent(slug)}/deals/${fila.dealId}` : `/p/${encodeURIComponent(slug)}/leads/${fila.persona.leadId}`, origen)}>{fila.persona.nombre ?? "Sin nombre"}</Enlace> : fila.persona.nombre ?? "Sin nombre") : "Sin nombre"}</td> : null}
                      {/* Sin acceso al equipo (`registros` para Pauta), closer y deal llegan proyectados a nulo: no se pintan. */}
                      {veEquipo ? <td>{fila.closer || sinCloserDe(metrica)}</td> : null}
                      <td>{fila.etapa ? nombreDeEtapa(fila.etapa) : "Sin deal"}</td>
                      <td className="py-3">{esFotoDeTramos && !fila.fecha ? "Sin fecha" : fecha(fila.fecha)}</td>
                      <td>{esFotoDeTramos
                        ? <Badge variant={TRAMOS_VENCIDOS.has(TRAMO_POR_NOMBRE.get(fila.bucket) ?? "") ? "peligro" : "neutro"}>{fila.bucket}</Badge>
                        : <Badge variant={tonoDeAntiguedad(fila.bucket)} className="cifra">{num(fila.antiguedad)}</Badge>}</td>
                      {metrica === "no_agendaron" ? <td><span className="cifra">{fila.ultimaActividad ? fecha(fila.ultimaActividad) : "—"}</span></td>
                        : conVentas ? <CeldasDeVentas fila={fila} /> : <CeldaDeImporte metrica={metrica} fila={fila} />}
                      {veEquipo ? <td>{fila.dealId ? <Button variant="link" nativeButton={false} render={<Enlace precarga="al-pasar" href={enlaceConVuelta(`/p/${encodeURIComponent(slug)}/deals/${fila.dealId}`, origen)} />}>Ver deal</Button> : "Sin deal"}</td> : null}
                    </tr>
                  ))}
                </tbody>
                {conVentas ? <PieDeVentas dinero={lista.dinero} registros={lista.subtotal.cantidad} columnasAntes={[veEquipo || (veLeads && (esListaDePauta || esListaDeOrigen)), veEquipo, true, true, true].filter(Boolean).length} columnasDespues={veEquipo ? 1 : 0} /> : null}
              </table>
            )}
          </CardContent>
        </Card>
        <nav aria-label="Paginación" className="flex items-center gap-3">
          {pagina > 1 ? <Button variant="outline" nativeButton={false} render={<Enlace precarga="nunca" href={`${enlaceDePagina}&pagina=${pagina - 1}`} />}>Anterior</Button> : <Button variant="outline" disabled>Anterior</Button>}
          <span className="cifra">Página {num(pagina)}</span>
          {pagina * TAMANO_PAGINA < lista.subtotal.cantidad ? <Button variant="outline" nativeButton={false} render={<Enlace precarga="nunca" href={`${enlaceDePagina}&pagina=${pagina + 1}`} />}>Siguiente</Button> : <Button variant="outline" disabled>Siguiente</Button>}
        </nav>
      </div>
    </PageShell>
  );
}
