import { Suspense } from "react";
import { PestanasDeMedia } from "@/components/media/pestanas-de-media";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarPorHacer } from "@/lib/media/por-hacer";
import type { PestanaDeMedia } from "@/lib/media/pestanas";
import type { ActorDeMedia } from "@/lib/media/piezas";

type Props = { tab: PestanaDeMedia | "ajustes"; actor: ActorDeMedia };

/** Las pestañas de toda pantalla de Media. Los números llegan después: la pantalla no los espera. */
export function Pestanas(props: Props) {
  return (
    <Suspense fallback={<PestanasDeMedia tab={props.tab} />}>
      <ConNumeros {...props} />
    </Suspense>
  );
}

async function ConNumeros({ tab, actor }: Props) {
  const { grabaciones, porEnviar, porAprobar } = await cargarPorHacer(db, actor, hoyEnBogota());
  return <PestanasDeMedia tab={tab} porHacer={{ grabaciones, edicion: porEnviar + porAprobar }} />;
}
