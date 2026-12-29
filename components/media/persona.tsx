import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/** El círculo con la inicial de un creador o un editor. Siempre va junto a su nombre escrito. */
export function InicialDe({ nombre, className }: { nombre: string; className?: string }) {
  return (
    <Avatar size="sm" aria-hidden className={className}>
      <AvatarFallback className="bg-marca-suave font-medium text-marca-texto">{nombre.trim().charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

export function Persona({ nombre, className }: { nombre: string; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <InicialDe nombre={nombre} />
      <span className="min-w-0 break-words">{nombre}</span>
    </span>
  );
}
