import type { ReactNode } from "react";
import type { GuionLlevado } from "@/lib/media/tipos-de-grabacion";
import { DistintivoDeClase } from "./clase-de-guion";
import { PanelLateral, RenglonDePanel } from "./panel-lateral";
import { TextoDeGuion } from "./texto-de-guion";

/** Un guion de la grabación, entero. `children`: lo que se sepa de él antes de su texto. */
export function PanelDeGuion({ guion, acciones, onCerrar, children }: { guion: GuionLlevado; acciones?: ReactNode; onCerrar: () => void; children?: ReactNode }) {
  const texto = <TextoDeGuion key={guion.id} guionId={guion.id} comienzo={guion.comienzo} />;
  return (
    <PanelLateral titulo={guion.titulo} cabecera={<DistintivoDeClase clase={guion.clase} />} acciones={acciones} onCerrar={onCerrar}>
      {children}
      {children ? <RenglonDePanel titulo="Guion">{texto}</RenglonDePanel> : texto}
      {guion.notas ? <p className="mt-4 text-sm break-words whitespace-pre-wrap text-muted-foreground">Notas del documento: {guion.notas}</p> : null}
    </PanelLateral>
  );
}
