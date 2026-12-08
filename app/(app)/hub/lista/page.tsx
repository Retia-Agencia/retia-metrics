import { Enlace } from "@/components/enlace";
import { notFound } from "next/navigation";
import { z } from "zod";
import { paginaConCapacidad } from "@/lib/auth/page-guards";
import { esAdministrador } from "@/lib/auth/roles";
import { programasVisibles } from "@/lib/auth/alcance";
import { rolDeVista } from "@/lib/auth/vista";
import { fecha, fechaHoraEnBogota, hoyEnBogota, monto, num } from "@/lib/format";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { parsearPeriodoUrl, resolverPeriodo } from "@/lib/periodo";
import { esListaDeVentas, TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { nombreDeEtapa } from "@/lib/queries/vista-metrica";
import { urlDeListaTodos } from "@/lib/hub-todos/navegacion";
import { PageShell } from "@/components/page-shell";
import { enlaceConVuelta, origenDeLaPagina, origenValido } from "@/lib/navegacion/volver";
import { TITULOS_DE_LISTA } from "@/lib/vocabulario-metricas";
import { CabeceraDeImporte, CabecerasDeVentas, CeldaDeImporte, CeldasDeVentas, PieDeVentas, ventasDelEncabezado } from "@/components/dashboard/dinero-de-ventas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { cargarDatosDeListaDelHub } from "@/lib/hub-todos/lista/cargar-datos";
import { COHORTE_ACTIVA, filtrosDeTodos } from "@/lib/hub-todos/filtros";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const esquema = z.object({
  metrica: z.enum(["caja", "agendas", "citas_debidas", "citas_sin_marcar", "shows", "shows_sin_grain", "sin_resultado", "cierres", "leads", "contratado", "atendidos_sin_valor", "atendidos_sin_grain", "perdidos_con_pagos"]),
  moneda: z.string().regex(/^[A-Z]{3}$/).optional(),
  pagina: z.string().regex(/^[1-9][0-9]{0,6}$/).transform(Number).pipe(z.number().max(1_000_000)).optional(),
});

const titulos = TITULOS_DE_LISTA;

export default async function ListaDeTodosPage({ searchParams }: Props) {
  // El closer no ve el Hub de todos los programas, como no ve el de uno (ADR 0082; decisión HUB-1, 30-oct).
  const session = await paginaConCapacidad(esAdministrador);
  const rol = await rolDeVista(session);
  const programas = await programasVisibles(session.user.id, rol);
  if (programas.length === 0) notFound();
  const busqueda = await searchParams;
  const filtros = await filtrosDeTodos(db, programas, busqueda, { aplica: true });
  const validado = esquema.safeParse(busqueda);
  if (!validado.success) notFound();
  const { metrica, moneda, pagina = 1 } = validado.data;
  if (moneda && metrica !== "caja") notFound();
  const conVentas = esListaDeVentas(metrica);
  const esListaDeLlamadas = (["agendas", "citas_debidas", "citas_sin_marcar", "shows"] as const).includes(metrica as never);
  const hoy = hoyEnBogota();
  const periodo = resolverPeriodo(parsearPeriodoUrl(busqueda), { hoy });
  const secciones = await cargarDatosDeListaDelHub(db, {
    programas: filtros.incluidos,
    metrica,
    periodo,
    hoy,
    moneda,
    pagina,
    cohortePorPrograma: filtros.cohortePorPrograma,
    nombreDeSku: filtros.nombreDeSku,
  });
  const programasPorId = new Map(filtros.incluidos.map((p) => [p.id, p]));
  const desde = typeof busqueda.desde === "string" ? busqueda.desde : undefined;
  const vuelta = origenValido(desde) ?? "/hub";
  const hrefPagina = (n: number) => {
    const href = urlDeListaTodos({ metrica, periodo, origen: desde ?? "/hub", moneda, filtros });
    return `${href}&pagina=${n}`;
  };
  const haySiguiente = secciones.some((s) => pagina * TAMANO_PAGINA < s.subtotal.cantidad);
  // El origen de ESTA lista para "Ver deal" (ticket 174).
  const origen = origenDeLaPagina("/hub/lista", busqueda);

  return (
    <PageShell titulo={titulos[metrica]} descripcion="Todos los programas visibles" volver={{ desde, porDefecto: { href: "/hub", etiqueta: "Hub" } }}>
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">Todos los programas</Badge>
          {filtros.cohorte !== TODAS_LAS_COHORTES ? (
            <Badge variant="secondary">Cohorte {filtros.cohorte === COHORTE_ACTIVA ? "activa" : filtros.cohorte}</Badge>
          ) : null}
          {filtros.nombreDeSku ? (
            <Badge variant="secondary">SKU {filtros.opcionesDeSku.find((opcion) => opcion.slug === filtros.nombreDeSku)?.nombre ?? filtros.nombreDeSku}</Badge>
          ) : null}
          <Badge variant="secondary">{metrica === "atendidos_sin_valor" || metrica === "atendidos_sin_grain" || metrica === "perdidos_con_pagos" ? `Foto de hoy: ${fecha(hoy)}` : `Periodo: ${fecha(periodo.a.desde)} a ${fecha(periodo.a.hasta)}`}</Badge>
          {moneda ? <Badge variant="secondary">{moneda}</Badge> : null}
        </div>
        {periodo.aviso ? <p role="status" className="text-sm text-muted-foreground">{periodo.aviso}</p> : null}
        {secciones.map((seccion) => {
          const programa = programasPorId.get(seccion.programId);
          if (!programa) return null;
          return (
            <Card key={seccion.programId}>
              <CardHeader>
                <CardTitle>{programa.nombre}</CardTitle>
                <p className="cifra">{num(seccion.subtotal.cantidad)} registros</p>
                {conVentas ? null : seccion.subtotal.caja.map((c) => <p className="cifra" key={c.moneda}>{monto(c.total, c.moneda)}</p>)}
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {seccion.filas.length === 0 ? <p>No hay filas en esta página para este programa.</p> : (
                  esListaDeLlamadas ? <table className="w-full text-sm">
                    <thead><tr className="text-left"><th>Programa</th><th>Persona</th><th>Closer</th><th>Hora</th><th>Resultado</th></tr></thead>
                    <tbody className="divide-y">
                      {seccion.filas.map((fila) => <tr key={fila.id}>
                        <td className="py-3">{programa.nombre}</td>
                        <td>{fila.persona ? <Enlace precarga="al-pasar" className="underline underline-offset-2" href={enlaceConVuelta(fila.dealId ? `/p/${encodeURIComponent(programa.slug)}/deals/${fila.dealId}` : `/p/${encodeURIComponent(programa.slug)}/leads/${fila.persona.leadId}`, origen)}>{fila.persona.nombre ?? "Sin nombre"}</Enlace> : "Sin nombre"}</td>
                        <td>{fila.closer || "Sin closer"}</td>
                        <td className="cifra">{fila.citaEn ? fechaHoraEnBogota(fila.citaEn) : fecha(fila.fecha)}</td>
                        <td>{fila.resultado ? ETIQUETA_DE_RESULTADO[fila.resultado as keyof typeof ETIQUETA_DE_RESULTADO] ?? fila.resultado : "Sin resultado"}</td>
                      </tr>)}
                    </tbody>
                  </table> : <table className="w-full text-sm">
                    <thead><tr className="text-left"><th>Closer</th><th>Etapa</th><th>Fecha</th><th>Días</th>{conVentas ? <CabecerasDeVentas /> : <CabeceraDeImporte metrica={metrica} />}<th>Deal</th></tr></thead>
                    <tbody className="divide-y">
                      {seccion.filas.map((fila) => (
                        <tr key={fila.id}>
                          <td className="py-3">{fila.closer || "Sin closer"}</td>
                          <td>{fila.etapa ? nombreDeEtapa(fila.etapa) : "Sin deal"}</td>
                          <td>{fecha(fila.fecha)}</td>
                          <td className="cifra">{num(fila.antiguedad)}</td>
                          {conVentas ? <CeldasDeVentas fila={fila} /> : <CeldaDeImporte metrica={metrica} fila={fila} />}
                          <td>{fila.dealId ? <Button variant="link" nativeButton={false} render={<Enlace precarga="al-pasar" href={enlaceConVuelta(`/p/${encodeURIComponent(programa.slug)}/deals/${fila.dealId}`, origen)} />}>Ver deal</Button> : "Sin deal"}</td>
                        </tr>
                      ))}
                    </tbody>
                    {conVentas ? <PieDeVentas dinero={seccion.dinero} ventas={ventasDelEncabezado(metrica, seccion.subtotal.cantidad)} columnasAntes={4} columnasDespues={1} /> : null}
                  </table>
                )}
              </CardContent>
            </Card>
          );
        })}
        <nav aria-label="Paginación" className="flex items-center gap-3">
          {pagina > 1 ? <Button variant="outline" nativeButton={false} render={<Enlace precarga="nunca" href={hrefPagina(pagina - 1)} />}>Anterior</Button> : <Button variant="outline" disabled>Anterior</Button>}
          <span className="cifra">Página {num(pagina)}</span>
          {haySiguiente ? <Button variant="outline" nativeButton={false} render={<Enlace precarga="nunca" href={hrefPagina(pagina + 1)} />}>Siguiente</Button> : <Button variant="outline" disabled>Siguiente</Button>}
        </nav>
        <Button variant="outline" nativeButton={false} render={<Enlace precarga="nunca" href={vuelta} />}>Volver al Hub</Button>
      </div>
    </PageShell>
  );
}
