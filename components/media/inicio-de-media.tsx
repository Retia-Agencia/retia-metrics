import { Enlace } from "@/components/enlace";
import { Card, CardContent } from "@/components/ui/card";
import { diaCercano, horaSuelta, num } from "@/lib/format";
import type { SaludDeCreador } from "@/lib/media/cargar-inicio";
import { hrefDeParrilla } from "@/lib/media/pestanas";
import type { SaludDeEdicion } from "@/lib/media/salud-de-edicion";
import { FALTA } from "./estado-de-espacio";
import { Bloque, Vacio } from "./piezas-para-editar";
import { ReglaDeCapacidad } from "./regla-de-capacidad";

/** Media › Inicio: UNA acción por creador y sus dos saludes, la de edición y la de publicación (ticket 581). */
export function QueHacerConCadaCreador({ creadores, diasParaElCrudo, hoy }: { creadores: SaludDeCreador[]; diasParaElCrudo: number; hoy: string }) {
  const [primero, ...siguen] = creadores;
  if (!primero) return <Vacio>Todavía no hay creadores activos. Agrégalos en la pestaña Creadores.</Vacio>;
  return (
    <>
      <Card className="gap-0 py-0">
        <h2 className="bg-foreground p-5 text-2xl leading-tight font-semibold tracking-tight text-balance text-background md:p-8 md:text-3xl">
          {queHacer(primero, hoy)}
        </h2>
        <CardContent className="py-4 md:px-8">
          <Detalle fila={primero} diasParaElCrudo={diasParaElCrudo} hoy={hoy} />
        </CardContent>
      </Card>
      {siguen.length > 0 ? (
        <Bloque titulo="Los demás creadores">
          <ul className="divide-y">
            {siguen.map((fila) => (
              <li key={fila.creadorId} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <h3 className="text-base font-medium">{queHacer(fila, hoy)}</h3>
                <Detalle fila={fila} diasParaElCrudo={diasParaElCrudo} hoy={hoy} />
              </li>
            ))}
          </ul>
        </Bloque>
      ) : null}
    </>
  );
}

function queHacer({ creador, queHacer: { accion, dia } }: SaludDeCreador, hoy: string): string {
  switch (accion) {
    case "anotar_editor": return `Anota quién edita para ${creador}`;
    case "grabar": return `Graba con ${creador} ${dia === hoy ? "hoy" : `a más tardar ${diaCercano(dia, hoy)}`}`;
    case "aprobar": return `Aprueba los videos de ${creador}: falta uno para ${diaCercano(dia, hoy)}`;
    case "editar": return `Edita más videos de ${creador}: falta uno para ${diaCercano(dia, hoy)}`;
  }
}

/** Hasta qué día hay qué publicar. */
function Publicacion({ fila: { creador, creadorId, publicacion }, hoy }: { fila: SaludDeCreador; hoy: string }) {
  if (!publicacion) {
    return (
      <>
        Faltan los espacios en que publica {creador}: sin ellos no se sabe hasta cuándo hay qué publicar.{" "}
        <Enlace precarga="al-pasar" href={hrefDeParrilla("normas", { creador: creadorId })} className={enlace}>Ponerlos en la parrilla</Enlace>
      </>
    );
  }
  const { hayHasta, vacio } = publicacion;
  if (!vacio) return hayHasta ? `Todos sus espacios tienen video hasta ${diaCercano(hayHasta, hoy)}.` : "Sus espacios no piden videos editados.";
  const hueco = `${diaCercano(vacio.dia, hoy)} a las ${horaSuelta(vacio.hora)}`;
  return `${hayHasta ? `Hay qué publicar hasta ${diaCercano(hayHasta, hoy)}.` : "Todavía no hay un día con todos sus videos."} El primer espacio sin video es ${hueco}: ${FALTA[vacio.falta].toLowerCase()}.`;
}

function hastaCuando({ trabajoHasta, primerDiaSinMaterial }: SaludDeEdicion, hoy: string): string {
  if (trabajoHasta === primerDiaSinMaterial) return `Hay trabajo hasta ${diaCercano(trabajoHasta, hoy)}, pero ese día ya no se completa.`;
  const queda = trabajoHasta ? `Hay trabajo hasta ${diaCercano(trabajoHasta, hoy)}.` : "Ya no queda nada por editar.";
  return `${queda} El primer día en que falta material es ${diaCercano(primerDiaSinMaterial, hoy)}.`;
}

const enlace = "rounded-lg text-sm text-marca-texto underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function Detalle({ fila, diasParaElCrudo, hoy }: { fila: SaludDeCreador; diasParaElCrudo: number; hoy: string }) {
  return (
    <div className="space-y-1 text-sm">
      <p><span className="font-medium">Publicación.</span> <Publicacion fila={fila} hoy={hoy} /></p>
      <Edicion fila={fila} diasParaElCrudo={diasParaElCrudo} hoy={hoy} />
    </div>
  );
}

function Edicion({ fila, diasParaElCrudo, hoy }: { fila: SaludDeCreador; diasParaElCrudo: number; hoy: string }) {
  const { creador, edicion, capacidades } = fila;
  const enEdicion = `/media/edicion?creador=${fila.creadorId}`;
  if (!edicion) {
    return (
      <p>
        <span className="font-medium">Edición.</span>{" "}
        {capacidades.length === 0
          ? "Falta anotar cuántos videos le editan al día: sin eso no se sabe para cuándo hay que grabar. "
          : "Con lo anotado, de aquí a un año no sale una fecha para grabar. Revisa quién le edita y cuánto al día. "}
        <Enlace precarga="al-pasar" href={enEdicion} className={enlace}>Anotarlo en Edición</Enlace>
      </p>
    );
  }
  return (
    <>
      <p><span className="font-medium">Edición.</span> {hastaCuando(edicion, hoy)}</p>
      <details>
        <summary className="w-fit cursor-pointer rounded-lg py-1 text-sm text-muted-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
          Ver la cuenta<span className="sr-only"> de {creador}</span>
        </summary>
        <dl className="grid gap-x-6 gap-y-3 pt-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Por editar</dt>
          <dd>
            {num(fila.porEditar)} {fila.porEditar === 1 ? "video" : "videos"}.{" "}
            <Enlace precarga="al-pasar" href={enEdicion} className={enlace}>Verlos en Edición</Enlace>
          </dd>
          <dt className="text-muted-foreground">Quién edita</dt>
          <dd className="space-y-2">
            {capacidades.map((capacidad) => (
              <div key={capacidad.editorId}>
                <p className="font-medium break-words">{capacidad.editor}</p>
                <ReglaDeCapacidad capacidad={capacidad} />
              </div>
            ))}
            {fila.entregadasHoy > 0 ? (
              <p>Hoy ya {fila.entregadasHoy === 1 ? "se entregó 1 video: se descuenta" : `se entregaron ${num(fila.entregadasHoy)} videos: se descuentan`} de lo que falta editar hoy.</p>
            ) : null}
          </dd>
        </dl>
        <p className="pt-3 text-xs text-muted-foreground">Se cuenta con que el crudo llega {diasParaElCrudo === 0 ? "el mismo día en que se graba" : diasParaElCrudo === 1 ? "un día hábil después de grabar" : `${num(diasParaElCrudo)} días hábiles después de grabar`}.</p>
      </details>
    </>
  );
}
