import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { credencialesKapso } from "@/lib/integraciones";
import { estadoDelNumero, type EstadoDelNumero as Estado } from "@/lib/kapso/numero";

const SITUACION: Record<Estado["situacion"], { variante: "exito" | "alerta" | "neutro"; texto: string }> = {
  conectado: { variante: "exito", texto: "Conectado y puede enviar" },
  con_limites: { variante: "alerta", texto: "Conectado con límites" },
  bloqueado: { variante: "alerta", texto: "Meta no lo deja enviar" },
  desconectado: { variante: "alerta", texto: "Desconectado" },
  sin_confirmar: { variante: "neutro", texto: "Conexión sin confirmar" },
};

async function consultar(programId: string): Promise<Estado | string> {
  try {
    const credenciales = await credencialesKapso(db, programId);
    if (!credenciales) return "Falta la llave o el número. Vuelve a conectarlo.";
    return await estadoDelNumero(credenciales, globalThis.fetch);
  } catch (error) {
    return error instanceof ErrorDeApp ? error.message : "Inténtalo en unos minutos.";
  }
}

export async function EstadoDelNumero({ programId }: { programId: string }) {
  const estado = await consultar(programId);
  if (typeof estado === "string") {
    return <p className="text-sm text-muted-foreground">No se pudo ver el estado del número. {estado}</p>;
  }
  const situacion = SITUACION[estado.situacion];
  const datos = [
    ["Número", estado.numero ?? "Sin dato"],
    ["Nombre que ve la persona", estado.nombreVisible ?? "Sin dato"],
    ["Meta al que pertenece", estado.metaId ? `Portafolio ${estado.metaId}` : "Sin dato"],
    ["Calidad", estado.calidad],
    ["Límite de envío", estado.limite],
  ];
  return (
    <div className="space-y-3">
      <Badge variant={situacion.variante}>{situacion.texto}</Badge>
      {estado.problemas.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {estado.problemas.map((problema) => <li key={problema}>{problema}</li>)}
        </ul>
      ) : null}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {datos.map(([titulo, valor]) => (
          <div key={titulo}>
            <dt className="text-xs text-muted-foreground">{titulo}</dt>
            <dd className="break-words">{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
