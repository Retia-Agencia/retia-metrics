import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";

export function Paginas({ pagina, paginas, hrefDe }: { pagina: number; paginas: number; hrefDe: (pagina: number) => string }) {
  if (paginas <= 1) return null;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-between text-sm text-muted-foreground">
      <span>Página {pagina} de {paginas}</span>
      <span className="flex gap-2">
        {pagina > 1 ? <Button variant="outline" size="sm" nativeButton={false} render={<Enlace precarga="nunca" href={hrefDe(pagina - 1)} />}>Anterior</Button> : null}
        {pagina < paginas ? <Button variant="outline" size="sm" nativeButton={false} render={<Enlace precarga="nunca" href={hrefDe(pagina + 1)} />}>Siguiente</Button> : null}
      </span>
    </nav>
  );
}
