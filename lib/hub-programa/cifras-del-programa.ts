import { NOMBRE_DE_TIPO_DE_CIERRE, TIPOS_DE_CITA, type TipoDeCierre, type TipoDeCita } from "@/lib/deals/tipo-de-cita";
import { num } from "@/lib/format";
import { cifrasClaveDeComercial, cifrasDelDia, cifrasDeCloser } from "@/lib/hub/cifras-de-comercial";
import { cifrasDeDinero, cifrasPorCohorte } from "@/lib/hub/cifras-de-dinero";
import { explicacionesDeComercial } from "@/lib/hub/explicaciones-de-comercial";
import { explicacionesDeDinero } from "@/lib/hub/explicaciones-de-dinero";
import { cifrasPorTipoDeCita } from "@/lib/hub/cifras-por-tipo-de-cita";
import { cifrasDeAuditoria, cifrasDeCaminos, cifrasDeEscalera, cifrasDelEmbudoComercial } from "@/lib/hub/cifras-de-recorridos";
import type { DatosDelHubDelPrograma } from "@/lib/hub-programa/cargar-datos";
import { explicacionDe, explicacionesDeRecorridos } from "@/lib/metricas/explicacion";
import { cifrasDeComisionPorCloser } from "@/lib/hub/cifras-de-comision";
import { comparacionesDe, nombreDePedido } from "@/lib/periodo";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { urlDeLista } from "@/lib/queries/vista-metrica";
import { cifrasDeObjetivos } from "@/lib/hub/cifras-de-objetivos";
import { explicacionesDeObjetivos } from "@/lib/hub/explicaciones-de-objetivos";
import type { DatosDeObjetivos } from "@/lib/queries/objetivos";

/** El contexto que las cifras de una vista usan para nombrar sus filtros y su periodo: lo comparten la pantalla y el resumen del MCP. */
export function contextoDeCifras(vista: VistaDelDashboard, programa: string, hoy: string) {
  return {
    programa,
    cohorte: vista.filtroDeCohorte.codigo,
    rango: vista.periodo.a,
    hoy,
    closer: vista.closers.find((closer) => closer.id === vista.claveCloser)?.label ?? null,
  };
}

type DatosComerciales = Extract<DatosDelHubDelPrograma, { seccion: "comercial" }>;
type DatosDeDinero = Extract<DatosDelHubDelPrograma, { seccion: "dinero" }>;

export function cifrasComercialesDelPrograma(e: {
  datos: DatosComerciales;
  programa: { slug: string; nombre: string };
  hoy: string;
  origen: string;
  veEquipo: boolean;
}) {
  const { datos, programa, hoy, origen } = e;
  const { vista, detalles } = datos;
  const comercial = datos.vistaComercial!;
  const detallesOperacion = datos.detallesOperacion;
  const contexto = contextoDeCifras(vista, programa.nombre, hoy);
  const explicaciones = explicacionesDeComercial();
  const recorridos = { contexto, explicaciones: explicacionesDeRecorridos() };
  const primeraComparacion = comparacionesDe(vista.periodo)[0];
  const referencia = primeraComparacion ? nombreDePedido(primeraComparacion.pedido, vista.periodo.preset) : undefined;
  const clave = cifrasClaveDeComercial({
    embudo: vista.embudo, anterior: vista.anterior?.embudo, referencia,
    detalles, evidencia: datos.evidencia, explicaciones, contexto,
  });
  const dia = cifrasDelDia({
    embudo: vista.embudo,
    showPorCita: datos.showPorCita!,
    detalles: { ...detalles, citas_sin_marcar: datos.detalleCitasSinMarcarComercial },
    evidencia: datos.evidencia,
    explicaciones,
    contexto,
  });
  for (const cifra of [clave.asistencia, clave.cierreDeVentas, clave.citaAVenta]) {
    if (cifra.explicacion.evidencia) {
      cifra.explicacion.evidencia.nota = "Personas del grupo de abajo de la fórmula. La lista completa permite revisar cada deal.";
    }
  }
  const escalera = cifrasDeEscalera({ ...recorridos, vista: comercial.escalera, referencia });
  const caminos = cifrasDeCaminos({ ...recorridos, embudo: vista.embudoEtapas });
  for (const camino of caminos) for (const [indice, paso] of camino.pasos.entries()) {
    const siguiente = camino.pasos[indice + 1]?.etapa;
    const detalle = detallesOperacion?.embudo;
    for (const [cifra, lista] of [
      [paso.pasaron, siguiente ? detalle?.pasos[siguiente] : undefined],
      [paso.siguen, detalle?.siguen[paso.etapa]],
      [paso.perdidos, detalle?.perdidos[paso.etapa]],
      [paso.diasMedianos, detalle?.tiempo[paso.etapa === "ganado" ? "ganado_parcial" : paso.etapa]],
    ] as const) {
      if (lista?.href && lista.resumen.disponible) {
        cifra.explicacion.evidencia = {
          href: lista.href, boton: `Ver los ${num(lista.resumen.subtotal.cantidad)} deals`, filas: [], nota: null,
        };
      }
    }
  }
  const embudo = cifrasDelEmbudoComercial({ ...recorridos, pasos: comercial.embudo, origen: comercial.origenEmbudo });
  for (const [indice, paso] of embudo.entries()) {
    const detalle = comercial.embudo[indice].detallePerdidos;
    if (paso.perdidos && detalle?.href && detalle.resumen.disponible) {
      paso.perdidos.explicacion.evidencia = {
        href: detalle.href,
        boton: `Ver los ${num(detalle.resumen.subtotal.cantidad)} deals del paso anterior`,
        filas: [],
        nota: "La lista abre el paso anterior completo, incluidos quienes avanzaron.",
      };
    }
  }
  const [conteosDeCitas, conteosDeVentas] = datos.distribucionPorTipo!;
  const hrefDeTipo = (metrica: "agendas" | "cierres", tipo: TipoDeCierre) => urlDeLista({
    slug: programa.slug,
    metrica,
    periodo: vista.periodo,
    origen,
    claveCloser: vista.claveCloser,
    cohorteId: datos.cohorteId,
    ...vista.filtrosDeSku,
    filtrosDeOrigen: { canal: vista.canal },
    ...(metrica === "agendas" ? { tipoDeCita: tipo as TipoDeCita } : { tipoDeCierre: tipo }),
  });
  const tipos = cifrasPorTipoDeCita({
    conteosDeCitas,
    conteosDeVentas,
    contexto,
    explicaciones: { citas: explicaciones.citas, ventas: explicaciones.ventas },
    enlaces: {
      citas: Object.fromEntries((Object.keys(TIPOS_DE_CITA) as TipoDeCita[]).map((tipo) => [tipo, hrefDeTipo("agendas", tipo)])),
      ventas: Object.fromEntries((Object.keys(NOMBRE_DE_TIPO_DE_CIERRE) as TipoDeCierre[]).map((tipo) => [tipo, hrefDeTipo("cierres", tipo)])),
    },
  });
  const auditoria = cifrasDeAuditoria({
    ...recorridos,
    embudo: vista.embudoEtapas,
    ventasSinLlamada: comercial.escalera.principal.grupos.ventas_sin_llamada,
  });
  return {
    dia,
    tipos,
    clave,
    escalera,
    caminos,
    embudo,
    motivos: auditoria.motivos,
    ventasSinLlamada: auditoria.ventasSinLlamada,
    closers: e.veEquipo ? vista.comparativo.map((fila) => cifrasDeCloser({
      fila,
      citasSinResultado: datos.detalleCitasSinMarcarComercial,
      detalles: detallesOperacion?.comparativo[fila.clave],
      explicaciones,
      contexto,
    })) : undefined,
  };
}

export function cifrasDeDineroDelPrograma(e: {
  datos: DatosDeDinero;
  programa: { nombre: string };
  hoy: string;
}) {
  const { datos, programa, hoy } = e;
  const { vista, detalles } = datos;
  const explicaciones = explicacionesDeDinero();
  const contexto = contextoDeCifras(vista, programa.nombre, hoy);
  const primeraComparacion = comparacionesDe(vista.periodo)[0];
  const cifras = cifrasDeDinero({
    dinero: vista.dinero,
    desgloseSkus: vista.desgloseSkus,
    caja: vista.caja,
    anterior: vista.anterior,
    origenDeLaCaja: datos.origenDeLaCaja,
    referencia: primeraComparacion ? nombreDePedido(primeraComparacion.pedido, vista.periodo.preset) : undefined,
    detalles,
    evidencia: datos.evidencia,
    enlaceDeSkus: datos.enlaceDeSkus,
    explicaciones,
    contexto,
  });
  return {
    cifras,
    cohortes: cifrasPorCohorte({
      filas: vista.ventasPorCohorte,
      detalles: datos.detallesPorCohorte,
      enlacesDeVentas: datos.enlacesDeVentasPorCohorte,
      explicaciones,
      contexto,
    }),
    // Solo si el cargador la leyó: quien no audita la comisión no recibe ni la cifra ni sus líneas (527).
    comisionPorCloser: datos.auditoriaDeComision
      ? cifrasDeComisionPorCloser({
          closers: datos.auditoriaDeComision,
          explicacion: explicacionDe("comision", { universo: "todas", moneda: "usd" }),
          contexto,
        })
      : undefined,
  };
}

export function cifrasDeObjetivosDelPrograma({ objetivos, programa, lunes, detalles, evidencia, enlacesDeLaSemana }: {
  objetivos: DatosDeObjetivos;
  programa: string;
  lunes: string;
  detalles?: Parameters<typeof cifrasDeObjetivos>[0]["detalles"];
  evidencia?: Parameters<typeof cifrasDeObjetivos>[0]["evidencia"];
  enlacesDeLaSemana?: Parameters<typeof cifrasDeObjetivos>[0]["enlacesDeLaSemana"];
}) {
  return cifrasDeObjetivos({
    datos: {
      leadsDeHoy: objetivos.leadsDeHoy, dia: objetivos.cupos.dia, semana: objetivos.cupos.semana,
      diasDeLaSemana: objetivos.semana, objetivoDeLeads: objetivos.objetivoDeLeads,
      leadsQueHacenFalta: objetivos.proyeccion.leadsRequeridosDia,
      leadsDeLaSemana: objetivos.leadsDeLaSemana,
    },
    explicaciones: explicacionesDeObjetivos(), programa, lunes, detalles, evidencia, enlacesDeLaSemana,
  });
}
