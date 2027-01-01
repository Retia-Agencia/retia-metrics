"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AvisoDeParecidos } from "@/components/deals/aviso-de-parecidos";
import { DetalleDeLlamada } from "@/components/deals/detalle-de-llamada";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { etiquetaDelEnlace } from "@/lib/deals/estado-de-llamada";
import { esDeFluxi } from "@/lib/fluxi/cita";
import { fechaHoraEnBogota } from "@/lib/format";
import type { AvisoDeParecido } from "@/lib/leads/parecidos";
import type { DealAbiertoBuscado, FilaLlamada } from "@/lib/queries/inbox";
import {
  asignarLlamadaSueltaAccion,
  buscarDealsAbiertosAccion,
  crearDealDesdeSueltaAccion,
  descartarLlamadaSueltaAccion,
} from "@/app/(app)/p/[programa]/inbox/acciones";
import { Campo, claseInput, DialogoForm, Vacio } from "@/components/deals/ficha/campos";
import { hrefSeguro } from "@/lib/enlaces/guardados";

/**
 * Sección 3 del Inbox (ticket 071, ADR 0049, decisión K2): "Llamadas sueltas" del programa
 * —las que entraron por Calendly o Fluxi sin deal—. Un closer las cuelga de un deal abierto que
 * busca por nombre o correo del lead. La reja de permisos vive en el servidor
 * (`asignarLlamadaSuelta`): esconder un botón no es seguridad.
 *
 * Mobile first: la fila apila su info y el botón envuelve; el selector de deal es un
 * diálogo con búsqueda.
 */
export function InboxLlamadasSueltas({
  llamadas,
  programId,
  origen,
}: {
  llamadas: FilaLlamada[];
  programId: string;
  /** El origen de la pantalla, para que "Ir al deal" del detalle vuelva aqui (ticket 174). */
  origen: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Llamadas sueltas</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {llamadas.length === 0 ? (
          <Vacio>
            No hay llamadas sin deal. Cuando entre una cita que el sistema no pudo colgar sola, aparece acá
            para que la asignes.
          </Vacio>
        ) : (
          <ul className="divide-y">
            {llamadas.map((fila) => (
              <FilaSuelta key={fila.callId} fila={fila} programId={programId} origen={origen} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const ETIQUETA_DE_VEREDICTO = { real: "Cita real", prueba: "Parece prueba", cancelada: "Cancelada" } as const;

function FilaSuelta({
  fila,
  programId,
  origen,
}: {
  fila: FilaLlamada;
  programId: string;
  origen: string;
}) {
  const { programa: programaSlug } = useParams<{ programa: string }>();
  const [abierto, setAbierto] = useState(false);
  const [creando, setCreando] = useState(false);
  const [descartando, setDescartando] = useState(false);
  const [verDetalle, setVerDetalle] = useState(false);
  const [asignando, setAsignando] = useState<string | null>(null);
  const router = useRouter();
  const deFluxi = esDeFluxi(fila.origen);
  const invitado = fila.leadEmail ? null : fila.invitado;

  async function colgar(dealId: string) {
    setAsignando(dealId);
    try {
      const r = await asignarLlamadaSueltaAccion({ callId: fila.callId, dealId });
      if (r.ok) {
        toast.success(r.movioAAgendado ? "Llamada asignada: el deal pasó a Agendado." : "Llamada asignada.");
        router.refresh();
      } else toast.error(r.error, { duration: 6000 });
    } finally {
      setAsignando(null);
    }
  }
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <span className="block truncate text-sm font-medium">{fila.leadEmail ?? invitado?.nombre ?? "Sin correo"}</span>
        {invitado?.nombre || invitado?.telefono ? (
          <p className="cifra text-xs text-muted-foreground">
            {[invitado.telefono, invitado.nombre ? "Sin correo" : null].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        <p className="cifra text-xs text-muted-foreground">
          {fila.fechaAgenda ? `Cita ${fechaHoraEnBogota(fila.fechaAgenda)}` : "Sin fecha de cita"}
        </p>
        {fila.explicacion ? (
          <p className="max-w-prose text-xs text-muted-foreground">
            <Badge variant={fila.explicacion.veredicto === "real" ? "alerta" : "neutro"} className="mr-1.5">
              {ETIQUETA_DE_VEREDICTO[fila.explicacion.veredicto]}
            </Badge>
            {fila.explicacion.causa}
          </p>
        ) : null}
        {fila.sueltaVieja ? (
          <p className="cifra text-xs text-destructive">Sigue suelta hace {textoDeHorasSuelta(fila.horasSuelta ?? 0)}</p>
        ) : null}
        {fila.linkCalendly ? (
          <a
            className="text-xs text-marca-texto underline-offset-2 hover:underline"
            href={hrefSeguro(fila.linkCalendly)}
            target="_blank"
            rel="noreferrer"
          >
            {etiquetaDelEnlace(fila.linkCalendly)}
          </a>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setVerDetalle(true)}>Ver por qué está suelta</Button>
        {fila.puedeColgar ? (
          <>
          {fila.sugerencias?.map((deal) => (
            <Button key={deal.dealId} size="sm" variant="secondary" disabled={asignando !== null} onClick={() => void colgar(deal.dealId)}>
              {asignando === deal.dealId ? "Colgando…" : `Es ella o él: colgar en ${deal.leadNombre ?? "Sin nombre"} · ${deal.leadEmail}`}
            </Button>
          ))}
          {(fila.posibles ?? 0) > (fila.sugerencias?.length ?? 0) ? (
            <span className="cifra text-xs text-muted-foreground">{fila.posibles} posibles</span>
          ) : null}
          <Button size="sm" variant="default" onClick={() => setAbierto(true)}>
            Buscar otro deal
          </Button>
          <Button size="sm" variant="default" onClick={() => setCreando(true)} disabled={!fila.leadEmail && !deFluxi}>
            Crear deal nuevo
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDescartando(true)}>
            Descartar
          </Button>
          </>
        ) : null}
      </div>
      {abierto ? (
        <DialogoAsignar callId={fila.callId} programId={programId} onCerrar={() => setAbierto(false)} />
      ) : null}
      {creando ? (
        <DialogoCrear
          callId={fila.callId}
          email={fila.leadEmail}
          deFluxi={deFluxi}
          invitado={deFluxi ? fila.invitado : undefined}
          onCerrar={() => setCreando(false)}
          onAsignar={() => {
            setCreando(false);
            setAbierto(true);
          }}
        />
      ) : null}
      {descartando ? (
        <DialogoDescartar callId={fila.callId} quien={fila.leadEmail ?? invitado?.nombre ?? "sin correo"} onCerrar={() => setDescartando(false)} />
      ) : null}
      {verDetalle ? (
        <DetalleDeLlamada programaSlug={programaSlug} callId={fila.callId} explicacionDeSuelta={fila.explicacion} conIrAlDeal origen={origen} onCerrar={() => setVerDetalle(false)} />
      ) : null}
    </li>
  );
}

function DialogoDescartar({ callId, quien, onCerrar }: { callId: string; quien: string; onCerrar: () => void }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [pendiente, setPendiente] = useState(false);

  async function descartar() {
    setPendiente(true);
    try {
      const r = await descartarLlamadaSueltaAccion({ callId, motivo });
      if (r.ok) {
        toast.success("Llamada descartada.");
        onCerrar();
        router.refresh();
      } else toast.error(r.error, { duration: 6000 });
    } finally {
      setPendiente(false);
    }
  }

  return (
    <DialogoForm
      titulo="Descartar la llamada"
      descripcion={`Solo para citas de prueba, duplicadas o que no van a ocurrir. Una persona real (${quien}) no se descarta: se cuelga de su deal o se le crea uno. Queda anulada con tu nombre y el motivo, y no cuenta en ninguna métrica.`}
      pendiente={pendiente}
      onCerrar={onCerrar}
      deshabilitarConfirmar={motivo.trim().length < 5}
      confirmar={{ texto: "Descartar", enCurso: "Descartando…", onClick: descartar }}
    >
      <Campo etiqueta="Motivo">
        <input className={claseInput} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: cita de prueba" />
      </Campo>
    </DialogoForm>
  );
}

function DialogoCrear({
  callId,
  email,
  deFluxi,
  invitado,
  onCerrar,
  onAsignar,
}: {
  callId: string;
  email: string | null;
  deFluxi: boolean;
  /** Lo que se sabe de quien agendó, para no volver a escribirlo. */
  invitado?: FilaLlamada["invitado"];
  onCerrar: () => void;
  onAsignar: () => void;
}) {
  const router = useRouter();
  const [correo, setCorreo] = useState(email ?? "");
  const [nombre, setNombre] = useState(invitado?.nombre ?? "");
  const [telefono, setTelefono] = useState(invitado?.telefono ?? "");
  const [pendiente, setPendiente] = useState(false);
  const [conflicto, setConflicto] = useState<string | null>(null);
  const [parecidos, setParecidos] = useState<AvisoDeParecido[]>([]);

  async function crear() {
    setPendiente(true);
    setConflicto(null);
    try {
      const r = await crearDealDesdeSueltaAccion({ callId, nombre, telefono, ...(email ? {} : { correo }), parecidosVistos: parecidos.map((p) => p.leadId) });
      if (r.ok) {
        toast.success(r.movioAAgendado ? "Deal creado: quedó en Agendado." : "Deal creado y llamada asignada.");
        onCerrar();
        router.refresh();
      } else if (r.parecidos) {
        setParecidos(r.parecidos);
      } else if (r.status === 409) {
        setConflicto(r.error);
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    } finally {
      setPendiente(false);
    }
  }

  return (
    <DialogoForm
      titulo="Crear deal desde la llamada"
      descripcion={email
        ? `El correo viene de ${deFluxi ? "Fluxi" : "Calendly"} y no se puede editar. Completa los datos que conozcas.`
        : "La cita llegó sin correo: escribe el que te dio la persona. Si ya tiene un deal, asígnala a ese."}
      pendiente={pendiente}
      onCerrar={onCerrar}
      deshabilitarConfirmar={!correo.trim()}
      confirmar={{ texto: parecidos.length > 0 ? "Crear de todos modos" : "Crear deal", enCurso: "Creando…", onClick: crear }}
    >
      <div className="min-w-0 space-y-3">
        <Campo etiqueta="Correo">
          <input type="email" className={claseInput} value={correo} readOnly={email !== null} onChange={(e) => { setCorreo(e.target.value); setParecidos([]); }} />
        </Campo>
        <Campo etiqueta="Nombre">
          <input className={claseInput} value={nombre} onChange={(e) => { setNombre(e.target.value); setParecidos([]); }} />
        </Campo>
        <Campo etiqueta="Teléfono">
          <input className={claseInput} value={telefono} onChange={(e) => { setTelefono(e.target.value); setParecidos([]); }} />
        </Campo>
        <AvisoDeParecidos parecidos={parecidos} />
        {conflicto ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{conflicto}</p>
            <Button type="button" size="sm" variant="outline" onClick={onAsignar}>
              Asignar a un deal
            </Button>
          </div>
        ) : null}
      </div>
    </DialogoForm>
  );
}

/**
 * El diálogo para colgar la suelta de un deal: busca deals abiertos del programa por nombre
 * o correo del lead (server action de solo lectura) y asigna el elegido. El
 * `DialogContent` lleva su envoltorio con `min-w-0` (regla del ticket) para que el texto
 * largo no reviente el ancho en el teléfono.
 */
function DialogoAsignar({
  callId,
  programId,
  onCerrar,
}: {
  callId: string;
  programId: string;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<DealAbiertoBuscado[]>([]);
  const [elegido, setElegido] = useState<DealAbiertoBuscado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [asignando, setAsignando] = useState(false);

  async function buscar() {
    setBuscando(true);
    try {
      const r = await buscarDealsAbiertosAccion({ programId, texto });
      if (r.ok) setResultados(r.deals);
      else toast.error(r.error, { duration: 6000 });
    } finally {
      setBuscando(false);
    }
  }

  async function asignar() {
    if (!elegido) return;
    setAsignando(true);
    try {
      const r = await asignarLlamadaSueltaAccion({ callId, dealId: elegido.dealId });
      if (r.ok) {
        toast.success(r.movioAAgendado ? "Llamada asignada: el deal pasó a Agendado." : "Llamada asignada.");
        onCerrar();
        router.refresh();
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    } finally {
      setAsignando(false);
    }
  }

  return (
    <DialogoForm
      titulo="Asignar la llamada a un deal"
      descripcion="Busca el deal abierto del lead por su nombre o correo y cuélgale esta llamada."
      pendiente={asignando}
      onCerrar={onCerrar}
      deshabilitarConfirmar={!elegido}
      confirmar={{ texto: "Asignar", enCurso: "Asignando…", onClick: asignar }}
    >
      <div className="min-w-0 space-y-3">
        <Campo etiqueta="Buscar el deal">
          <input
            className={claseInput}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void buscar();
              }
            }}
            placeholder="Nombre o correo del lead"
          />
        </Campo>
        <Button type="button" size="sm" variant="outline" onClick={() => void buscar()} disabled={buscando}>
          {buscando ? "Buscando…" : "Buscar"}
        </Button>

        {resultados.length === 0 ? (
          <p className="text-xs text-muted-foreground">Escribe y busca: te muestro los deals abiertos que casan.</p>
        ) : (
          <ul className="max-h-64 divide-y overflow-auto rounded-lg border border-border">
            {resultados.map((d) => (
              <li key={d.dealId}>
                <button
                  type="button"
                  onClick={() => setElegido(d)}
                  className={
                    elegido?.dealId === d.dealId
                      ? "flex w-full flex-col gap-0.5 bg-muted px-3 py-2 text-left"
                      : "flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-muted"
                  }
                >
                  <span className="truncate text-sm font-medium">{d.leadNombre ?? d.leadEmail}</span>
                  <span className="truncate text-xs text-muted-foreground">{d.leadEmail}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {elegido ? (
          <p className="text-xs text-muted-foreground">
            Elegido: <span className="font-medium">{elegido.leadNombre ?? elegido.leadEmail}</span>
          </p>
        ) : null}
      </div>
    </DialogoForm>
  );
}

/** Con 48 horas o más se dice en días; por debajo, en horas (421, recorrido visual). */
function textoDeHorasSuelta(horas: number): string {
  if (horas >= 48) return `${Math.floor(horas / 24)} días`;
  return horas === 1 ? "1 hora" : `${horas} horas`;
}
