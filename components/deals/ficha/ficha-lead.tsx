"use client";

import { Enlace } from "@/components/enlace";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FichaDeDeal } from "@/lib/queries/ficha-deal";
import { CampoCedula } from "@/components/leads/campo-cedula";
import { Dato, Vacio } from "./campos";

/** `rutaDelLead`: la ficha del lead (ticket 073), con todos sus envíos y sus otros deals. */
export function FichaLead({ ficha, rutaDelLead, puedeEscribir }: { ficha: FichaDeDeal; rutaDelLead: string; puedeEscribir: boolean }) {
  const { lead } = ficha;
  async function copiar(valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      toast.success("Contacto copiado");
    } catch {
      toast.error("No se pudo copiar el contacto");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lead y contactos</CardTitle>
        <Enlace precarga="nunca"
          href={rutaDelLead}
          className="w-fit rounded-lg text-xs text-marca-texto underline-offset-2 outline-none transition-colors duration-150 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Ver la ficha del lead: envíos y otros deals
        </Enlace>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Dato etiqueta="Nombre">{lead.nombre}</Dato>
          <Dato etiqueta="Correo">{lead.email}</Dato>
          <Dato etiqueta="Teléfono">{lead.telefono}</Dato>
          {lead.cedula === undefined ? null : <CampoCedula leadId={lead.id} cedula={lead.cedula} puedeEditar={puedeEscribir} />}
        </dl>
        {ficha.contactos.length === 0 ? (
          <Vacio>Este lead no tiene contactos adicionales.</Vacio>
        ) : (
          <ul className="divide-y">
            {ficha.contactos.map((contacto) => (
              <li key={contacto.id} className="flex min-w-0 flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0">
                <span className="text-xs text-muted-foreground">{contacto.tipo === "correo" ? "Correo" : "Teléfono"}</span>
                <span className="min-w-0 flex-1 break-words text-sm" title={contacto.valor}>{contacto.valor}</span>
                {contacto.esPrincipal ? <Badge variant="neutro">Principal</Badge> : null}
                {!contacto.confirmado ? <Badge variant="alerta">Sin confirmar</Badge> : null}
                <Button size="xs" variant="ghost" onClick={() => copiar(contacto.valor)} aria-label={`Copiar ${contacto.valor}`}>
                  Copiar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
