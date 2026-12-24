import { Suspense } from "react";
import { Enlace } from "@/components/enlace";
import { EstadoDelMensaje } from "@/components/pushes/estado-del-mensaje";
import { ListaDePushes } from "@/components/pushes/lista-de-pushes";
import { db } from "@/lib/db";
import { estadosAlDia, pushesDelPrograma, type PushVisible } from "@/lib/queries/pushes-del-programa";

type AlDia = ReturnType<typeof estadosAlDia>;

async function EstadoAlDia({ push, alDia }: { push: PushVisible; alDia: AlDia }) {
  const { estados } = await alDia;
  return <EstadoDelMensaje avisos={(estados.get(push.id) ?? push.estado).avisos} />;
}

async function FallaDeMeta({ alDia }: { alDia: AlDia }) {
  const { falla } = await alDia;
  return falla
    ? <p role="status" className="text-sm text-muted-foreground">No pudimos preguntarle a Meta por los mensajes. {falla} Ves lo último que supimos.</p>
    : null;
}

export async function PushesDelPrograma({ programId, slug, enlaceAIntegraciones }: {
  programId: string; slug: string; enlaceAIntegraciones: string;
}) {
  const pushes = await pushesDelPrograma(db, programId);
  if (!pushes) {
    return (
      <p className="text-sm">
        Primero conecta el número de WhatsApp del programa en{" "}
        <Enlace precarga="nunca" href={enlaceAIntegraciones} className="font-medium text-marca-texto underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          Integraciones
        </Enlace>
        . Desde ahí salen los pushes.
      </p>
    );
  }
  const alDia = estadosAlDia(db, programId, pushes, globalThis.fetch);
  // Una llave nueva en cada carga: sin ella, refrescar tras guardar esperaría a Meta con la pantalla vieja.
  const carga = crypto.randomUUID();
  return (
    <ListaDePushes
      programId={programId} slug={slug} pushes={pushes}
      estados={Object.fromEntries(pushes.map((push) => [
        push.id,
        <Suspense key={carga} fallback={<EstadoDelMensaje avisos={push.estado.avisos} />}>
          <EstadoAlDia push={push} alDia={alDia} />
        </Suspense>,
      ]))}
      falla={<Suspense key={carga} fallback={null}><FallaDeMeta alDia={alDia} /></Suspense>}
    />
  );
}
