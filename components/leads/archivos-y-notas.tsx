"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { agregarArchivoAccion, agregarNotaAccion, pedirSubidaDeAnexoAccion, quitarAnexoAccion } from "@/app/(app)/p/[programa]/leads/acciones";
import { SubirArchivo } from "@/components/archivos/subir-archivo";
import { claseTextarea, Vacio } from "@/components/deals/ficha/campos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fechaHoraEnBogota, num } from "@/lib/format";
import type { AnexoDelLead } from "@/lib/queries/anexos-del-lead";

/**
 * Lo que el equipo guarda en una persona (ticket 569): notas y archivos (el RUT, por ejemplo), con quién
 * los agregó y cuándo. La lista la ve quien abre la ficha; agregar y quitar es `puedeEscribir`, PROYECCIÓN
 * de la capacidad `escribeEnLaPersona`: la reja de verdad son las acciones del servidor. Tras cada
 * escritura hace `router.refresh()`, que la pantalla que acaba de escribir no recibe sola.
 */
export function ArchivosYNotas({ leadId, slug, anexos, puedeEscribir }: {
  leadId: string;
  slug: string;
  anexos: AnexoDelLead[];
  puedeEscribir: boolean;
}) {
  const router = useRouter();
  const idNota = useId();
  const [nota, setNota] = useState("");
  const [pendiente, iniciar] = useTransition();

  function guardarNota() {
    iniciar(async () => {
      const r = await agregarNotaAccion({ leadId, nota });
      if (r.ok) {
        toast.success("Nota guardada");
        setNota("");
        router.refresh();
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    });
  }

  function quitar(anexo: AnexoDelLead) {
    const que = anexo.nombreArchivo ? `«${anexo.nombreArchivo}»` : "esta nota";
    if (!window.confirm(`¿Quitar ${que}? Dejará de verse en la ficha.`)) return;
    iniciar(async () => {
      const r = await quitarAnexoAccion({ anexoId: anexo.id });
      if (r.ok) {
        toast.success(anexo.nombreArchivo ? "Archivo quitado" : "Nota quitada");
        router.refresh();
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Archivos y notas · <span className="cifra">{num(anexos.length)}</span>
        </CardTitle>
      </CardHeader>
      {puedeEscribir ? (
        <CardContent className="space-y-4">
          <form
            className="space-y-2"
            onSubmit={(evento) => {
              evento.preventDefault();
              guardarNota();
            }}
          >
            <label htmlFor={idNota} className="block text-xs font-medium text-muted-foreground">Nota</label>
            <textarea
              id={idNota}
              value={nota}
              onChange={(evento) => setNota(evento.target.value)}
              disabled={pendiente}
              rows={3}
              className={claseTextarea}
            />
            <Button type="submit" size="sm" disabled={pendiente || nota.trim() === ""}>
              {pendiente ? "Guardando…" : "Guardar nota"}
            </Button>
          </form>
          <SubirArchivo
            varios
            conCamara={false}
            textoDelBoton="Subir archivos"
            textoDeExito={(n) => (n === 1 ? "Archivo guardado." : `${n} archivos guardados.`)}
            ayuda="Por ejemplo, el RUT. Imagen o PDF, máximo 5 MB cada uno."
            pedirSubida={(meta) => pedirSubidaDeAnexoAccion({ leadId, ...meta })}
            alSubir={async (archivoId, nombre) => {
              const r = await agregarArchivoAccion({ leadId, archivoId, nombre });
              if (!r.ok) throw new Error(r.error);
              router.refresh();
            }}
          />
        </CardContent>
      ) : null}
      {anexos.length === 0 ? (
        <Vacio>Aún no hay archivos ni notas.</Vacio>
      ) : (
        <ul className="divide-y border-t">
          {anexos.map((anexo) => (
            <li key={anexo.id} className="space-y-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="neutro">{anexo.archivoId ? "Archivo" : "Nota"}</Badge>
                {anexo.archivoId ? (
                  <a
                    className="min-w-0 break-all text-marca-texto underline-offset-2 hover:underline"
                    href={`/p/${slug}/archivos/${anexo.archivoId}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {anexo.nombreArchivo}
                  </a>
                ) : null}
                <span className="ml-auto text-xs text-muted-foreground">
                  {anexo.autor} · {fechaHoraEnBogota(anexo.creadoEn)}
                </span>
                {puedeEscribir ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={pendiente}
                    onClick={() => quitar(anexo)}
                    aria-label={anexo.nombreArchivo ? `Quitar ${anexo.nombreArchivo}` : `Quitar la nota de ${anexo.autor}`}
                  >
                    Quitar
                  </Button>
                ) : null}
              </div>
              {anexo.nota ? <p className="whitespace-pre-wrap break-words">{anexo.nota}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
