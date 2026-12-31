import { paginaConAdministracionGlobal } from "@/lib/auth/page-guards";
import { veDetalleTecnico } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { HORAS_SIN_CALIDAD, type EstadoDeFuente } from "@/lib/queries/salud-fuentes";
import { PageShell } from "@/components/page-shell";
import { PantallaFija, clasesDeZonaConScroll } from "@/components/layout/pantalla-fija";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fechaHoraEnBogota, haceCuanto, hoyEnBogota, num } from "@/lib/format";
import {
  EntregasWebhook,
  SelectorYRefresco,
  type EntregaVista,
} from "@/components/admin/entregas-webhook";
import { programaPreferidoDeCookie } from "@/lib/programa-preferido-servidor";
import { type AuditoriaCalendly, type EstadoSuscripcion } from "@/lib/calendly/auditoria";
import { db } from "@/lib/db";
import { TablaDePlantillas } from "@/components/dashboard/tabla-de-plantillas";
import { cargarDatosDeSalud } from "@/lib/ajustes/salud/cargar-datos";

export const dynamic = "force-dynamic";

/**
 * `/ajustes/salud`: Conexión de formularios (ticket 110; se llamó Webhook Health hasta el 359). Un lugar donde
 * ver cada entrega del webhook —el codigo HTTP, el motivo y el lead que trajo—, la
 * conciliacion con la hoja mientras las dos convivan, y el aviso de salud de la fuente
 * (ticket 107).
 *
 * La ve quien administra (`esAdministrador`: gerente y developer). `paginaConRol("gerente")`
 * lo enforza en el servidor: el developer pasa por `puedeAcceder` (ADR 0025) y un closer
 * es rebotado —nunca se compara `rol === "..."` a mano—. Es una pantalla por programa: el
 * programa es frontera y NUNCA se cruzan dos (ADR 0043). El programa sale del slug de la
 * URL (id opaco), no de la sesion.
 *
 * La lista de entregas muestra las ultimas 25 y carga mas bajo demanda (keyset por
 * fecha e id, sin `OFFSET`): el historial puede ser enorme y traerlo entero no escala.
 */

/** El tono del estado de una fuente: bien, atento o mal. */
const TONO_ESTADO: Record<EstadoDeFuente, "exito" | "info" | "alerta" | "peligro" | "neutro"> = {
  al_dia: "exito",
  volvio: "info",
  sin_respuestas: "alerta",
  muerta: "peligro",
  sin_envios: "neutro",
};

const TEXTO_ESTADO: Record<EstadoDeFuente, string> = {
  al_dia: "Al día",
  volvio: "Volvió",
  sin_respuestas: "Sin respuestas",
  muerta: "Muerta",
  sin_envios: "Sin envíos",
};

export default async function SaludPage({
  searchParams,
}: {
  searchParams: Promise<{ programa?: string; desde?: string }>;
}) {
  const sesion = await paginaConAdministracionGlobal();
  // El detalle de plantillas de URL es de quien configura la pauta (developer): se pregunta por la
  // capacidad central, nunca comparando el rol (restricciones › capacidades-por-rol).
  const verDetalleTecnico = veDetalleTecnico(await rolDeVista(sesion));
  const { programa: slugPedido, desde } = await searchParams;

  // Quien administra ve todos los programas activos (no una membresia de closer): esta
  // pantalla es de operacion del sistema.
  const preferido = await programaPreferidoDeCookie();
  const hoy = hoyEnBogota();
  const datos = await cargarDatosDeSalud(db, { slugPedido, programaPreferido: preferido, hoy, ahora: new Date() });
  const { programas, programa } = datos;
  if (programas.length === 0) {
    return (
      <PageShell
        titulo="Conexión de formularios"
        descripcion="Cada envío de formulario, por programa."
        volver={{ desde, porDefecto: { href: "/ajustes", etiqueta: "Ajustes" } }}
        fija
      >
        <PantallaFija>
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">
              No hay programas activos todavía. Crea uno desde la ficha de un programa para ver la salud
              de su intake.
            </CardContent>
          </Card>
        </PantallaFija>
      </PageShell>
    );
  }

  if (!programa || !("paginaEntregas" in datos)) return null;
  const { paginaEntregas, paginaHuerfanas, salud, conciliacion, calendlyPrograma, grain, auditoriaCalendly, vistaDeOrigen } = datos;
  // Org compartida sin round robin (ADR 0098): en ese estado solo entran los eventos
  // personales de los closers. El aviso vive en la tarjeta de Calendly.
  const faltaRoundRobinCompartida = calendlyPrograma.orgCompartida && calendlyPrograma.eventType === null;

  const saludDelPrograma = salud.filter((s) => s.programId === programa.id);
  const entregasVista: EntregaVista[] = paginaEntregas.entregas.map((e) => ({
    ...e,
    recibidoEn: e.recibidoEn.toISOString(),
  }));
  const huerfanasVista: EntregaVista[] = paginaHuerfanas.entregas.map((e) => ({
    ...e,
    recibidoEn: e.recibidoEn.toISOString(),
  }));

  return (
    <PageShell
      titulo="Conexión de formularios"
      descripcion="Cada envío de formulario, por programa: el código, el motivo y el lead que trajo."
      acciones={<SelectorYRefresco programas={programas} slugActual={programa.slug} />}
      volver={{ desde, porDefecto: { href: "/ajustes", etiqueta: "Ajustes" } }}
      fija
    >
      <PantallaFija>
        {/* La alarma de las lecturas de Grain (ADR 0112, ticket 328). */}
        {grain.marcada ? (
          <Card className="shrink-0">
            <CardHeader>
              <CardTitle className="text-base">Lecturas de Grain fallidas</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="text-tono-alerta">
                {num(grain.fallidas)} {grain.fallidas === 1 ? "llamada" : "llamadas"} con link de Grain sin transcript
                {grain.agotadas > 0 ? ` (${num(grain.agotadas)} sin más reintentos)` : ""}.
              </p>
              {grain.lista.map((f) => (
                <div key={f.callId} className="flex flex-wrap items-center gap-2">
                  <Badge variant={f.agotada ? "peligro" : "alerta"}>{f.codigo}</Badge>
                  <span className="text-muted-foreground">
                    {f.intentos} {f.intentos === 1 ? "intento" : "intentos"}
                    {f.ultimoIntentoEn ? ` · último ${haceCuanto(f.ultimoIntentoEn)}` : ""}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{f.callId}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}
        {/* El aviso de salud de la fuente (ticket 107). */}
        <Card className="shrink-0">
          <CardHeader>
            <CardTitle className="text-base">Estado del intake</CardTitle>
          </CardHeader>
          <CardContent>
            {saludDelPrograma.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Este programa no tiene una fuente activa. Actívala desde la ficha del programa para
                empezar a recibir leads.
              </p>
            ) : (
              <div className="space-y-1 text-sm">
                {saludDelPrograma.map((s) => (
                  <div key={s.sourceId} className="flex flex-wrap items-center gap-2">
                    <Badge variant={TONO_ESTADO[s.estado]}>{TEXTO_ESTADO[s.estado]}</Badge>
                    <span className="font-medium">{s.nombre}</span>
                    <span className="text-muted-foreground">último envío {haceCuanto(s.ultimo)}</span>
                    {s.sobresPendientes > 0 ? (
                      <span className="text-tono-alerta">
                        · {num(s.sobresPendientes)} sobres sin procesar
                      </span>
                    ) : null}
                    {s.sinCalidad > 0 ? (
                      <span className="text-tono-alerta">
                        · {num(s.sinCalidad)} {s.sinCalidad === 1 ? "envío" : "envíos"} completos sin calidad en {HORAS_SIN_CALIDAD} h
                      </span>
                    ) : null}
                    {s.llamadasSueltasViejas > 0 ? (
                      <span className="text-destructive"> · {num(s.llamadasSueltasViejas)} citas llevan más de un día sin deal</span>
                    ) : null}
                    {s.dealsConCitaSinLlamada > 0 ? (
                      <span className="text-destructive"> · {num(s.dealsConCitaSinLlamada)} deals traen cita pero no tienen llamada</span>
                    ) : null}
                    {s.trazaRota ? (
                      <span className="text-tono-alerta">
                        · {num(s.pagosSinId)} de {num(s.pagos)} envíos pagos sin anuncio ({HORAS_SIN_CALIDAD} h)
                      </span>
                    ) : null}
                    {s.fbclidRoto ? (
                      <span className="text-tono-alerta">
                        · {num(s.pagosSinFbclid)} de {num(s.pagos)} envíos pagos sin fbclid ({HORAS_SIN_CALIDAD} h)
                      </span>
                    ) : null}
                    {s.pagosIdDesconocido > 0 ? (
                      <span className="text-muted-foreground">
                        · {num(s.pagosIdDesconocido)} con anuncio desconocido
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className={clasesDeZonaConScroll("space-y-6")}>
          <TarjetaCalendly auditoriaCalendly={auditoriaCalendly} faltaRoundRobinCompartida={faltaRoundRobinCompartida} />

          {/* Las plantillas de URL de los anuncios activos: salieron del Hub (374), son de quien configura la pauta. */}
          {verDetalleTecnico ? <TablaDePlantillas plantillas={vistaDeOrigen.plantillas} descripciones={DESCRIPCIONES_DE_PLANTILLA} /> : null}

          {/* Las entregas del programa, 25 por página y "Ver anteriores" bajo demanda. */}
          <EntregasWebhook
            entregas={entregasVista}
            titulo={`Entregas — ${programa.nombre}`}
            programaSlug={programa.slug}
            cursorInicial={paginaEntregas.cursor}
          />

          {/* La conciliacion con la hoja mientras convivan (ticket 110). */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Conciliación con Sheets</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
            {conciliacion.estado === "sin_hoja" ? (
              <p className="text-muted-foreground">
                Este programa no tiene una hoja de Google configurada, así que no hay nada que conciliar.
              </p>
            ) : conciliacion.estado === "error" ? (
              <p className="text-tono-peligro">
                No se pudo leer la hoja: {conciliacion.mensaje}
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-muted-foreground">
                  <span className="cifra">{num(conciliacion.conciliacion.totalHoja)}</span> envíos en la
                  hoja ·{" "}
                  <span className="cifra">{num(conciliacion.conciliacion.totalCrm)}</span> en el CRM.
                </p>
                <ConciliacionLista
                  titulo="En la hoja y NO en el CRM"
                  tokens={conciliacion.conciliacion.enHojaNoEnCrm}
                  vacio="Todo lo que está en la hoja llegó al CRM."
                  tono="peligro"
                />
                <ConciliacionLista
                  titulo="En el CRM y NO en la hoja"
                  tokens={conciliacion.conciliacion.enCrmNoEnHoja}
                  vacio="Todo lo que está en el CRM está también en la hoja."
                  tono="alerta"
                />
              </div>
            )}
            </CardContent>
          </Card>

          {/* Las que no son de ningun programa: los avisos de Fluxi y las que llegaron a una direccion que no existe. */}
          {huerfanasVista.length > 0 ? (
            <EntregasWebhook
              entregas={huerfanasVista}
              titulo="Entregas sin programa"
              cursorInicial={paginaHuerfanas.cursor}
            />
          ) : null}
        </div>
      </PantallaFija>
    </PageShell>
  );
}

function TarjetaCalendly({ auditoriaCalendly, faltaRoundRobinCompartida }: { auditoriaCalendly: AuditoriaCalendly; faltaRoundRobinCompartida: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Calendly</CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {faltaRoundRobinCompartida ? (
          <p className="mb-4 text-tono-alerta">
            La organización de Calendly es compartida y falta el round robin: solo entran los eventos personales.
          </p>
        ) : null}
        {auditoriaCalendly.estado === "sin_token" ? (
          <p className="text-muted-foreground">Este programa no tiene token de Calendly.</p>
        ) : auditoriaCalendly.estado === "error" ? (
          <p className="text-tono-peligro">
            No se pudo auditar Calendly: {auditoriaCalendly.mensaje}
          </p>
        ) : (
          <div className="space-y-4">
            <BadgeSuscripcion estado={auditoriaCalendly.suscripcion} />
            <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <span>
                <span className="cifra">{num(auditoriaCalendly.citasRevisadas)}</span> citas de las
                últimas 48 h ·
              </span>
              <Badge
                variant={auditoriaCalendly.faltantes.length === 0 ? "exito" : "peligro"}
                className="cifra"
              >
                {num(auditoriaCalendly.faltantes.length)} sin llamada
              </Badge>
            </p>
            {auditoriaCalendly.faltantes.length > 0 ? (
              <ul className="divide-y">
                {auditoriaCalendly.faltantes.map((cita) => (
                  <li key={cita.uuidInvitado} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{cita.nombre ?? "Sin nombre"}</span>
                      {cita.cancelada ? <Badge variant="neutro">Cancelada</Badge> : null}
                      {cita.motivo === "reagenda_sin_llamada" ? (
                        <Badge variant="alerta">Mitad de reagenda</Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground">{cita.correo ?? "Sin correo"}</p>
                    <p className="text-xs text-muted-foreground">
                      Inicio <span className="cifra">{fechaHoraEnBogota(cita.inicio)}</span> · creada{" "}
                      <span className="cifra">{fechaHoraEnBogota(cita.creada)}</span>
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function BadgeSuscripcion({ estado }: { estado: EstadoSuscripcion }) {
  if (estado.tipo === "activa") return <Badge variant="exito">Suscripción activa</Badge>;
  if (estado.tipo === "ausente") return <Badge variant="peligro">Sin suscripción</Badge>;
  if (estado.tipo === "deshabilitada") {
    return <Badge variant="peligro">Suscripción deshabilitada ({estado.estado})</Badge>;
  }
  return <Badge variant="alerta">Faltan eventos: {estado.faltan.join(", ")}</Badge>;
}

/** Una lista de tokens de la conciliacion, con su estado vacio escrito. */
function ConciliacionLista({
  titulo,
  tokens,
  vacio,
  tono,
}: {
  titulo: string;
  tokens: string[];
  vacio: string;
  tono: "peligro" | "alerta";
}) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <span className="font-medium">{titulo}</span>
        <Badge variant={tokens.length === 0 ? "exito" : tono} className="cifra">
          {num(tokens.length)}
        </Badge>
      </div>
      {tokens.length === 0 ? (
        <p className="text-muted-foreground">{vacio}</p>
      ) : (
        <ul className="cifra max-h-48 overflow-y-auto text-xs text-muted-foreground">
          {tokens.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const DESCRIPCIONES_DE_PLANTILLA = {
  vieja: "facebook / cpc con ad_id: la de Retia antes del 29-sep. Se rastrea hasta el anuncio, pero content y term significan conjunto y anuncio.",
  pauta: "paid_social con utm_id={{ad.id}}: la plantilla oficial (ADR 0099).",
  otra: "Trae algún id pero no es ninguna de las dos; revisar.",
  sinId: "El anuncio no tiene parámetros de URL o no trae ad_id ni utm_id: sus registros no se pueden atribuir al anuncio.",
} as const;
