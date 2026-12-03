import { configuraPrograma, type Rol } from "@/lib/auth/roles";

export function rutaDelCatalogoDeSkus(rol: Rol | undefined | null, programaSlug: string): string | null {
  return configuraPrograma(rol)
    ? `/p/${encodeURIComponent(programaSlug)}/programa?seccion=ventas#cohortes`
    : null;
}
