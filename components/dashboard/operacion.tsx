import { Enlace } from "@/components/enlace";
import type { ReactNode } from "react";
import type { cifrasClaveDeComercial, cifrasDelDia, CifrasDeCloser } from "@/lib/hub/cifras-de-comercial";
import type { cifrasDeEscalera, cifrasDelEmbudoComercial, cifrasDeCaminos, cifrasDeAuditoria } from "@/lib/hub/cifras-de-recorridos";
import type { CifraDeMetrica } from "@/lib/metricas/cifra";
import { Cifra, CifraConLista } from "@/components/cifra-con-lista";
import { Escalera } from "@/components/dashboard/escalera";
import { BarraApilada100, EmbudoDeBarras, LeyendaDeBarras } from "@/components/graficas/barras";
import { EnlaceAInfo } from "@/components/hub/info-de-pagina";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { num, pct, usd } from "@/lib/format";
import { ETIQUETA_CRITERIO_DE_CLOSER } from "@/lib/criterios-de-closer";
import { AREAS, ETIQUETA_DE_AREA } from "@/lib/atribucion/canal";
import type {
  AreaEmbudoComercial,
  OrigenEmbudoComercial,
  PasoDelEmbudoComercial,
} from "@/lib/queries/embudo-comercial";
import type { EtapaDelCamino } from "@/lib/queries/embudo-etapas";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import type { VistaDeEscalera } from "@/lib/queries/vista-escalera";
import {
  type DetalleDeCifra,
  type DetallesDeOperacion,
  type DetallesDelDashboard,
} from "@/lib/queries/vista-metrica";
import { Caja, Tabla } from "@/components/dashboard/piezas";
import { nombreCorto, nombreLargo, UNIVERSO_COMERCIAL } from "@/lib/vocabulario-metricas";
import { CifraDeRazon } from "@/components/cifra-de-razon";
import { NOMBRE_DE_TIPO_DE_CIERRE, TIPOS_DE_CITA, type TipoDeCierre, type TipoDeCita } from "@/lib/deals/tipo-de-cita";
import type { CifrasPorTipoDeCita } from "@/lib/hub/cifras-por-tipo-de-cita";

const ETIQUETA_DEL_PASO: Record<PasoDelEmbudoComercial["paso"], string> = {
  creados: "Deals creados",
  agendaron: "Agendaron",
  tuvieron_show: "Tuvieron show",
  compraron: "Compraron",
};

const ETIQUETA_DE_ETAPA: Record<EtapaDelCamino, string> = {
  en_gestion: "En gestión",
  contactado: "Contactado",
  calificado: "Calificado",
  agendado: "Agendado",
  atendido: "Atendido",
  compromiso_verbal: "Compromiso",
  ganado: "Ganado",
};

const LEYENDA_DE_ETAPAS = [
  { etiqueta: "Pasaron", tono: "exito" },
  { etiqueta: "Siguen aquí", tono: "alerta" },
  { etiqueta: "Se perdieron aquí", tono: "peligro" },
] as const;

export function textoComisionPrograma(): string {
  return "La comisión corresponde a cada SKU y su porcentaje se congela con el primer abono de la línea.";
}

/** Comparativo compacto que Hoy conserva; Comercial reúne estas cifras en su tabla de closers. */
export function Comparativo({ vista, detalles, titulo = "¿Cómo va cada closer?" }: { vista: VistaDelDashboard; detalles?: DetallesDeOperacion["comparativo"]; titulo?: string; contexto?: string }) {
  return <Card><CardHeader><CardTitle className="text-base">{titulo}</CardTitle><p className="text-xs text-muted-foreground">Citas y realizadas {ETIQUETA_CRITERIO_DE_CLOSER.quien_tomo_la_llamada}; ventas y comisión {ETIQUETA_CRITERIO_DE_CLOSER.dueno_del_deal}; lo que entró a caja {ETIQUETA_CRITERIO_DE_CLOSER.quien_registro_el_abono}.</p></CardHeader><CardContent>
    {vista.comparativo.length === 0 ? <p className="text-sm text-muted-foreground">Nadie registró actividad en este rango.</p> : <div className="overflow-x-auto"><Tabla cabeceras={["Closer", nombreCorto("citas"), nombreCorto("asistencia"), nombreCorto("ventas"), nombreCorto("cierre_de_ventas"), nombreCorto("entro_a_caja")] }>
      {vista.comparativo.map((fila) => {
        const c = detalles?.[fila.clave];
        return <tr key={fila.clave}><td className="py-2">{fila.closerId ?? "Sin closer"}</td><td className="cifra text-right"><Celda titulo={nombreLargo("citas")} detalle={c?.agendas}>{num(fila.agendas)}</Celda></td><td className="cifra text-right"><Celda titulo={nombreLargo("asistencia")} detalle={c?.grupo_citas}><CifraDeRazon razon={fila.razonShow} formato={pct} /></Celda></td><td className="cifra text-right"><Celda titulo={nombreLargo("ventas")} detalle={c?.cierres}>{num(fila.cierres)}</Celda></td><td className="cifra text-right"><Celda titulo={nombreLargo("cierre_de_ventas")} detalle={c?.grupo_shows}><CifraDeRazon razon={fila.razonCierre} formato={pct} /></Celda></td><td className="cifra text-right"><Celda titulo={nombreLargo("entro_a_caja")} detalle={c?.caja}><Caja caja={fila.caja} /></Celda></td></tr>;
      })}
    </Tabla></div>}
  </CardContent></Card>;
}

function Titulo({ id, children, sinInfo = false }: { id: string; children: string; sinInfo?: boolean }) {
  return <CardTitle className="flex items-center gap-1.5 text-base">{children}{sinInfo ? null : <EnlaceAInfo seccion={id} etiqueta={children} />}</CardTitle>;
}

function Celda({ titulo, detalle, children, cifra }: { titulo: string; detalle?: DetalleDeCifra | null; children: ReactNode; cifra?: CifraDeMetrica }) {
  if (cifra) return <Cifra cifra={cifra} tamano="celda">{children}</Cifra>;
  return <CifraConLista titulo={titulo} detalle={detalle ?? undefined}>{children}</CifraConLista>;
}

function Caminos({ vista, detalles, cifras }: { vista: VistaDelDashboard; detalles?: DetallesDeOperacion["embudo"]; cifras?: CifrasDeComercial["caminos"] }) {
  const titulo = "¿Dónde se quedan y cuánto tardan?";
  const tiempo = new Map(vista.embudoEtapas.tiempoEnEtapa.map((fila) => [fila.etapa, fila.medianaDiasHabiles]));
  const detalle = (grupo: "pasos" | "siguen" | "perdidos", etapa: EtapaDelCamino) => detalles?.[grupo][etapa];
  return <Card><CardHeader><Titulo id="etapas" sinInfo={!!cifras}>{titulo}</Titulo>{cifras ? <p className="text-xs text-muted-foreground">Abiertos, aunque hayan vuelto a una etapa anterior. Se perdieron aquí: hoy en Cierre Perdido.</p> : null}</CardHeader><CardContent className="space-y-6">
    <LeyendaDeBarras items={LEYENDA_DE_ETAPAS} />
    {vista.embudoEtapas.conversion.porCamino.map((camino) => <section key={camino.camino} className="space-y-3">
      <h3 className="font-medium">{camino.camino === "setter" ? "Camino del setter" : "Camino de la llamada"}</h3>
      {camino.pasos.map((paso, indice) => {
        const c = cifras?.find((c) => c.camino === camino.camino)?.pasos.find((p) => p.etapa === paso.etapa);
        const mediana = tiempo.get(paso.etapa === "ganado" ? "ganado_parcial" : paso.etapa) ?? null;
        const siguiente = camino.pasos[indice + 1]?.etapa;
        return <div key={paso.etapa} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3"><p className="text-sm">{ETIQUETA_DE_ETAPA[paso.etapa]}</p><p className="cifra text-xs text-muted-foreground">{c ? <Cifra cifra={c.diasMedianos} tamano="celda">{mediana === null ? "—" : `${num(mediana, mediana % 1 === 0 ? 0 : 1)} días hábiles`}</Cifra> : mediana === null ? "—" : `${num(mediana, mediana % 1 === 0 ? 0 : 1)} días hábiles`}</p></div>
          <BarraApilada100 segmentos={[
            { clave: "pasaron", etiqueta: "Pasaron", cantidad: paso.pasaron, cifra: c?.pasaron, detalle: siguiente ? detalle("pasos", siguiente) : undefined, tono: "exito" },
            { clave: "siguen", etiqueta: "Siguen aquí", cantidad: paso.siguenAqui, cifra: c?.siguen, detalle: detalle("siguen", paso.etapa), tono: "alerta" },
            { clave: "perdidos", etiqueta: "Se perdieron aquí", cantidad: paso.perdidosAqui, cifra: c?.perdidos, detalle: detalle("perdidos", paso.etapa), tono: "peligro" },
          ]} />
        </div>;
      })}
    </section>)}
  </CardContent></Card>;
}

function RendimientoDelEquipo({ vista, cifras, citasSinResultado }: { cifras?: CifrasDeCloser[]; vista: VistaDelDashboard; citasSinResultado?: DetalleDeCifra }) {
  const titulo = "Rendimiento del equipo";
  // Con el filtro de closer, las demás filas saldrían en cero por el filtro, no por la realidad.
  const filas = vista.claveCloser ? vista.comparativo.filter((fila) => fila.clave === vista.claveCloser) : vista.comparativo;
  if (filas.length === 0) return null;
  return <Card><CardHeader><Titulo id="closers" sinInfo={!!cifras}>{titulo}</Titulo>{cifras ? <p className="text-xs text-muted-foreground">Las tres tasas cuentan personas: quien tuvo dos citas cuenta una vez. Citas sin resultado cuenta citas. Las citas, llamadas y ventas de cada closer están en El día con el filtro de closer. Sin casos sale «—».</p> : null}</CardHeader><CardContent className="overflow-x-auto">
    <Tabla cabeceras={["Closer", nombreCorto("asistencia"), nombreCorto("cierre_de_ventas"), nombreCorto("cita_a_venta"), "Citas sin resultado"]}>
      {filas.map((fila) => {
        const cifrasFila = cifras?.find((c) => c.clave === fila.clave);
        const sinResultado = citasSinResultado?.resumen.grupos
          .filter((grupo) => grupo.claveCloser === fila.clave)
          .reduce((total, grupo) => total + grupo.cantidad, 0) ?? 0;
        return <tr key={fila.clave}>
          <td className="py-2">{fila.closerId ?? "Sin closer"}</td>
          <td className="cifra text-right">{cifrasFila ? <Cifra cifra={cifrasFila.asistencia} tamano="celda" /> : <CifraDeRazon razon={fila.razonShow} formato={pct} />}</td>
          <td className="cifra text-right">{cifrasFila ? <Cifra cifra={cifrasFila.cierreDeVentas} tamano="celda" /> : <CifraDeRazon razon={fila.razonCierre} formato={pct} />}</td>
          <td className="cifra text-right">{cifrasFila ? <Cifra cifra={cifrasFila.citaAVenta} tamano="celda" /> : fila.agendaAVenta === null ? "—" : pct(fila.agendaAVenta)}</td>
          <td className="cifra text-right">{cifrasFila ? <Cifra cifra={cifrasFila.citasSinResultado} tamano="celda" /> : num(sinResultado)}</td>
        </tr>;
      })}
    </Tabla>
  </CardContent></Card>;
}

function MotivosDePerdida({ vista, cifras }: { cifras?: CifrasDeComercial["motivos"]; vista: VistaDelDashboard }) {
  return <Card><CardHeader><CardTitle className="text-base">Motivos de pérdida</CardTitle></CardHeader><CardContent>{vista.embudoEtapas.motivosDePerdida.length === 0 ? <p className="text-sm text-muted-foreground">Sin motivos en este periodo.</p> : <Tabla cabeceras={["Motivo", "Deals", "Ticket estimado"]}>{vista.embudoEtapas.motivosDePerdida.map((m) => <tr key={m.motivo}><td>{m.motivo}</td><td className="cifra text-right">{cifras ? <Cifra cifra={cifras.find((c) => c.motivo === m.motivo)!.deals} tamano="celda" /> : num(m.deals)}</td><td className="cifra text-right">{cifras ? <Cifra cifra={cifras.find((c) => c.motivo === m.motivo)!.ticket} tamano="celda" /> : usd(m.ticketPerdidoUsd)}</td></tr>)}</Tabla>}</CardContent></Card>;
}

export interface PasoComercialConDetalle extends PasoDelEmbudoComercial {
  detalle?: DetalleDeCifra;
  detallePerdidos?: DetalleDeCifra;
}

export interface CifrasDeComercial {
  dia: ReturnType<typeof cifrasDelDia>;
  tipos: CifrasPorTipoDeCita;
  clave: ReturnType<typeof cifrasClaveDeComercial>;
  escalera: ReturnType<typeof cifrasDeEscalera>;
  embudo: ReturnType<typeof cifrasDelEmbudoComercial>;
  caminos: ReturnType<typeof cifrasDeCaminos>;
  motivos: ReturnType<typeof cifrasDeAuditoria>["motivos"];
  ventasSinLlamada: ReturnType<typeof cifrasDeAuditoria>["ventasSinLlamada"];
  closers?: CifrasDeCloser[];
}

export function Operacion({
  cifras,
  vista, detalles, detallesOperacion, citasSinResultado, vistaEscalera,
  embudoComercial, origenEmbudo = "completo", enlacesDeOrigen,
  areaEmbudo = "todas", enlacesDeArea,
  veEquipo = true,
}: {
  cifras?: CifrasDeComercial;
  vista: VistaDelDashboard;
  detalles?: DetallesDelDashboard;
  detallesOperacion?: DetallesDeOperacion;
  citasSinResultado?: DetalleDeCifra;
  vistaEscalera?: VistaDeEscalera;
  embudoComercial?: PasoComercialConDetalle[];
  origenEmbudo?: "todos" | OrigenEmbudoComercial;
  enlacesDeOrigen?: Record<"todos" | "completo" | "parcial", string>;
  areaEmbudo?: "todas" | AreaEmbudoComercial;
  enlacesDeArea?: Record<"todas" | AreaEmbudoComercial, string>;
  veEquipo?: boolean;
}) {
  const grupo = vista.embudo.grupo;
  const ventasSinLlamada = vistaEscalera?.principal.grupos.ventas_sin_llamada;
  const opciones = [{ clave: "todos", etiqueta: "Todos" }, { clave: "completo", etiqueta: "Formulario completo" }, { clave: "parcial", etiqueta: "Parcial" }] as const;
  const embudoCortado = areaEmbudo !== "todas" || origenEmbudo !== "todos";
  const opcionesDeArea = [{ clave: "todas", etiqueta: "Todas" }, ...AREAS.map((area) => ({ clave: area, etiqueta: ETIQUETA_DE_AREA[area] }))] as const;
  return <section id="operacion" className="scroll-mt-4 space-y-4">
    {cifras ? null : <p className="text-xs text-muted-foreground">{UNIVERSO_COMERCIAL}</p>}
    {cifras ? <div className="space-y-3"><h3 className="text-lg font-semibold">El día</h3><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {[cifras.dia.citas, cifras.dia.realizadas, cifras.dia.ventas, cifras.dia.showPorCita, cifras.dia.ventasSobreLlamadas, cifras.dia.ventasSobreCitas]
        .filter((cifra) => cifra.explicacion.evidencia !== null)
        .map((cifra) => cifra.concepto === "citas"
          ? <div key={cifra.concepto} className="flex min-w-0 flex-col gap-1 rounded-xl border border-transparent bg-card pb-3.5 shadow-tarjeta transition-colors duration-150 hover:border-marca">
            <Cifra cifra={cifra} mostrarCobertura className="flex-1 border-transparent bg-transparent shadow-none hover:border-transparent" />
            <LineaDeConfirmadas cifra={cifras.dia.confirmadas} />
          </div>
          : <Cifra key={cifra.concepto} cifra={cifra} mostrarCobertura />)}
    </div><TablaDeTipos cifras={cifras} /></div> : null}
    {veEquipo ? <RendimientoDelEquipo vista={vista} citasSinResultado={citasSinResultado} cifras={cifras?.closers} /> : null}
    {embudoComercial ? <Card><CardHeader><Titulo id="embudo" sinInfo={!!cifras}>¿Dónde se pierden?</Titulo></CardHeader><CardContent className="space-y-4">
      <div className="space-y-2">
        {enlacesDeOrigen ? <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Origen del deal"><span className="mr-1 text-xs text-muted-foreground">Origen del deal</span>{opciones.map((opcion) => <Button key={opcion.clave} size="sm" variant={origenEmbudo === opcion.clave ? "default" : "outline"} nativeButton={false} render={<Enlace precarga="nunca" scroll={false} href={enlacesDeOrigen[opcion.clave]} />}>{opcion.etiqueta}</Button>)}</div> : null}
        {enlacesDeArea ? <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Área"><span className="mr-1 text-xs text-muted-foreground">Área</span>{opcionesDeArea.map((opcion) => <Button key={opcion.clave} size="sm" variant={areaEmbudo === opcion.clave ? "default" : "outline"} nativeButton={false} render={<Enlace precarga="nunca" scroll={false} href={enlacesDeArea[opcion.clave]} />}>{opcion.etiqueta}</Button>)}</div> : null}
      </div>
      {cifras ? <p className="text-xs text-muted-foreground">Compraron solo cuenta ventas con show antes del pago; las demás van en su línea aparte. Si el periodo terminó hace poco (los días de madurez del programa), aún pueden llegar ventas. Completo significa que la persona terminó el formulario, aunque haya empezado con un parcial.</p> : null}
      <EmbudoDeBarras pasos={embudoComercial.map((paso, indice) => ({
        clave: paso.paso,
        etiqueta: ETIQUETA_DEL_PASO[paso.paso],
        cantidad: paso.cantidad,
        cifra: cifras?.embudo[indice].cantidad,
        cifraDelPct: cifras?.embudo[indice].porcentaje,
        detalle: paso.detalle,
        pctDelPaso: paso.pctDelPaso,
        perdidos: indice === 0 ? undefined : { cantidad: paso.perdidos, detalle: paso.detallePerdidos, cifra: cifras?.embudo[indice].perdidos ?? undefined },
        composicion: paso.composicion ? [
          { clave: "completo", etiqueta: "Completo", cantidad: paso.composicion.completo, tono: "primario" },
          { clave: "parcial", etiqueta: "Parcial", cantidad: paso.composicion.parcial, tono: "info" },
          { clave: "manual", etiqueta: "Manual", cantidad: paso.composicion.manual, tono: "neutro" },
        ] : undefined,
        contenidoInferior: paso.paso === "tuvieron_show" && grupo.sinMarcar > 0
          ? embudoCortado
            ? <p className="text-xs text-muted-foreground">Las citas sin marcar todavía no se cortan por origen.</p>
            : <Badge variant="alerta">{cifras?.clave.sinMarcar
              ? <Cifra cifra={cifras.clave.sinMarcar} tamano="celda" />
              : <Celda titulo="Citas pasadas sin marcar" detalle={detalles?.grupo_pendientes}>{num(grupo.sinMarcar)}</Celda>} citas pasadas sin marcar: parte pudieron ser shows</Badge>
          : paso.paso === "compraron"
            ? embudoCortado
              ? <p className="text-xs text-muted-foreground">Ventas sin llamada todavía no se corta por origen.</p>
              : ventasSinLlamada && ventasSinLlamada.deals > 0
                ? <p className="text-sm text-muted-foreground">+<Celda cifra={cifras?.ventasSinLlamada ?? undefined} titulo="Ventas sin llamada registrada" detalle={ventasSinLlamada.detalle}>{num(ventasSinLlamada.deals)}</Celda> sin llamada registrada</p>
                : undefined
            : undefined,
      }))} />
    </CardContent></Card> : null}
    {vistaEscalera ? <Escalera vista={vistaEscalera} cifras={cifras?.escalera} /> : null}
    <MotivosDePerdida vista={vista} cifras={cifras?.motivos} />
    <Caminos vista={vista} detalles={detallesOperacion?.embudo} cifras={cifras?.caminos} />
  </section>;
}

/** La línea «Confirmadas» bajo la tarjeta de Citas (421): las mismas citas, con su «de N» y su lista. Sin lista no se muestra. */
function LineaDeConfirmadas({ cifra }: { cifra: CifraDeMetrica }) {
  if (cifra.explicacion.evidencia === null) return null;
  return <p className="flex flex-wrap items-baseline gap-x-1.5 px-3.5 text-xs text-muted-foreground">
    <span>{cifra.rotulo}</span>
    <Cifra cifra={cifra} tamano="celda" />
    {cifra.linea ? <span>{cifra.linea.antes}{cifra.linea.cifra ? <b className="cifra font-medium text-foreground">{cifra.linea.cifra}</b> : null}{cifra.linea.despues}</span> : null}
  </p>;
}

function TablaDeTipos({ cifras }: { cifras: CifrasDeComercial }) {
  const tiposBase = Object.keys(TIPOS_DE_CITA) as TipoDeCita[];
  const filas: TipoDeCierre[] = tiposBase.filter((tipo) => tipo !== "sin_definir" || cifras.tipos.citas[tipo].valor !== 0 || cifras.tipos.ventas[tipo].valor !== 0);
  filas.push("sin_llamada");
  const celda = (cifra: CifraDeMetrica) => cifra.valor
    ? <Cifra cifra={cifra} tamano="celda" />
    // `px-1` = el relleno del botón de la cifra con lista: sin él los ceros quedan corridos en la misma columna.
    : <span className="cifra px-1">0</span>;
  return <Card>
    <CardHeader>
      <CardTitle className="text-base">¿Qué tipo de cita fue y cuál cerró la venta?</CardTitle>
      <p className="text-xs text-muted-foreground">Cada cita se compara con la anterior del mismo deal. Ventas usa la última cita atendida hasta el día de la venta.</p>
    </CardHeader>
    <CardContent className="space-y-3">
      <Tabla cabeceras={["Tipo de cita", "Citas", "Ventas"]}>
        {filas.map((tipo) => <tr key={tipo}>
          <td className="py-2">{NOMBRE_DE_TIPO_DE_CIERRE[tipo]}</td>
          <td className="py-2 text-right">{tipo === "sin_llamada" ? <span aria-label="No aplica">·</span> : celda(cifras.tipos.citas[tipo])}</td>
          <td className="py-2 text-right">{celda(cifras.tipos.ventas[tipo])}</td>
        </tr>)}
        <tr className="bg-marca-suave font-semibold">
          <td className="py-2">Total</td>
          <td className="py-2 text-right">{celda(cifras.dia.citas)}</td>
          <td className="py-2 text-right">{celda(cifras.dia.ventas)}</td>
        </tr>
      </Tabla>
      <p className="text-xs text-muted-foreground">Los totales son las mismas Citas y Ventas de arriba. Sin definir aparece solo cuando tiene casos.</p>
    </CardContent>
  </Card>;
}
