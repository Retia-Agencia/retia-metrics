"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { LayoutGrid, Plus } from "lucide-react";
import { crearProgramaInactivoAccion } from "@/app/(app)/p/[programa]/programa/acciones-programa";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { inicialesDe } from "@/lib/format";
import {
  RUTA_HUB_TODOS,
  VALOR_PROGRAMA_TODOS,
  rutaAlCambiarDePrograma,
} from "@/lib/nav";
import { slugDesdeNombre } from "@/lib/programas/slug";
import { cn } from "@/lib/utils";

type Programa = { slug: string; nombre: string };

/**
 * El selector de programa, arriba de la barra (ADR 0050, ticket 097). Los programas
 * nunca se suman ni se promedian entre si, asi que se navega de uno a otro: elegir otro
 * cambia la URL y mantiene la tab (`rutaAlCambiarDePrograma`). La lista llega ya acotada
 * al alcance de la sesion (ADR 0048) y como dato (ADR 0012): este componente no conoce
 * ningun programa. Ofrecer solo los visibles es comodidad; la reja es el 404 de la ruta.
 */
export function ProgramSwitcher({
  programas,
  actual,
  inactivos,
  puedeCrear,
  ofreceTodos: puedeVerTodos = true,
  rutasOfrecidas,
  colapsado,
}: {
  programas: readonly Programa[];
  inactivos: readonly Programa[];
  puedeCrear: boolean;
  /** "Todos los programas" (ADR 0048) no es para quien no ve el equipo comercial (ticket 102). */
  ofreceTodos?: boolean;
  /** El programa de la URL, o el que abren las tabs de programa si la ruta no tiene uno. */
  actual: string | null;
  /**
   * Las rutas que el menú ofrece en un programa (ADR 0149): al cambiar, la pestaña solo se conserva si
   * el destino la ofrece (la operación, solo donde la persona opera).
   */
  rutasOfrecidas?: (slug: string, activo: boolean) => readonly string[];
  /** El menú está en solo íconos: el programa se ve por sus iniciales. */
  colapsado: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [abierto, setAbierto] = useState(false);
  const [pendiente, startTransition] = useTransition();
  const [nuevo, setNuevo] = useState({ nombre: "", slug: "" });
  const [editandoSlug, setEditandoSlug] = useState(false);
  const [slugEditado, setSlugEditado] = useState(false);

  const ofreceTodos = puedeVerTodos && programas.length >= 2;
  const enTodos = pathname === RUTA_HUB_TODOS || pathname.startsWith(`${RUTA_HUB_TODOS}/`);
  const seleccionado = ofreceTodos && enTodos ? VALOR_PROGRAMA_TODOS : actual;
  const items = [
    ...(ofreceTodos ? [{ value: VALOR_PROGRAMA_TODOS, label: "Todos los programas" }] : []),
    ...programas.map((p) => ({ value: p.slug, label: p.nombre })),
    ...inactivos.map((p) => ({ value: p.slug, label: `${p.nombre} (inactivo)` })),
  ];
  const elegido = items.find((item) => item.value === seleccionado)?.label;
  const nombre = [...programas, ...inactivos].find((p) => p.slug === seleccionado)?.nombre;
  const slugsInactivos = new Set(inactivos.map((programa) => programa.slug));

  if (items.length === 0 && !puedeCrear) return null;

  return (
    <div className={cn("flex items-center gap-1.5", colapsado && "md:flex-col")}>
      {items.length > 0 ? (
        <Select
          value={seleccionado}
          // Sin `items`, Base UI pinta el VALOR (el slug) en el trigger, no el nombre.
          items={items}
          onValueChange={(slug) => {
            if (typeof slug !== "string" || slug === seleccionado) return;
            router.push(
              rutaAlCambiarDePrograma(pathname, slug, searchParams, {
                activo: !slugsInactivos.has(slug),
                ofrecidas: rutasOfrecidas?.(slug, !slugsInactivos.has(slug)),
              }),
            );
          }}
        >
          <Tooltip texto={elegido ?? "Programa"} disabled={!colapsado}>
            <SelectTrigger
              aria-label="Programa"
              className={cn(
                "min-w-0 flex-1 font-medium",
                colapsado && "md:w-full md:flex-none md:justify-center md:px-0 md:[&>svg:last-child]:hidden",
              )}
            >
              <SelectValue
                placeholder="Selecciona un programa"
                className={cn("block! min-w-0 truncate", colapsado && "md:sr-only")}
              />
              {colapsado ? (
                <span aria-hidden className="hidden text-xs font-semibold md:block">
                  {seleccionado === VALOR_PROGRAMA_TODOS ? <LayoutGrid /> : inicialesDe(nombre ?? "") || "?"}
                </span>
              ) : null}
            </SelectTrigger>
          </Tooltip>
          <SelectContent align="start" alignItemWithTrigger={false} className="w-auto max-w-72 min-w-(--anchor-width) p-1">
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} className="py-1.5">
                <span className="max-w-56 whitespace-normal">{item.label}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}

      {puedeCrear ? (
        <Dialog open={abierto} onOpenChange={setAbierto}>
          <Tooltip texto="Nuevo programa">
            <DialogTrigger
              render={
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Nuevo programa"
                  className={cn(colapsado && "md:w-full")}
                />
              }
            >
              <Plus />
            </DialogTrigger>
          </Tooltip>
          <DialogContent>
            <DialogTitle>Nuevo programa</DialogTitle>
            <DialogDescription>
              Se crea inactivo y te lleva a su configuración paso a paso.
            </DialogDescription>
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                startTransition(async () => {
                  const resultado = await crearProgramaInactivoAccion(nuevo);
                  if (!resultado.ok) {
                    toast.error("No se pudo crear", { description: resultado.error });
                    return;
                  }
                  setAbierto(false);
                  router.push(`/p/${resultado.slug}/programa`);
                  router.refresh();
                });
              }}
            >
              <label className="block space-y-1 text-sm">
                <span className="text-muted-foreground">Nombre</span>
                <Input
                  value={nuevo.nombre}
                  onChange={(event) => {
                    const nombre = event.target.value;
                    setNuevo({
                      ...nuevo,
                      nombre,
                      slug: slugEditado ? nuevo.slug : slugDesdeNombre(nombre),
                    });
                  }}
                  required
                />
              </label>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                {editandoSlug ? (
                  <Input
                    aria-label="Dirección"
                    value={nuevo.slug}
                    onChange={(event) => {
                      setSlugEditado(true);
                      setNuevo({ ...nuevo, slug: event.target.value });
                    }}
                    required
                  />
                ) : (
                  <span>Dirección: /p/{nuevo.slug}</span>
                )}
                {!editandoSlug ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditandoSlug(true)}>
                    Cambiar
                  </Button>
                ) : null}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setAbierto(false)}>
                  Cancelar
                </Button>
                <Button type="submit" size="sm" disabled={pendiente}>
                  Crear
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
