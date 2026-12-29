import type { ReactNode } from "react";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import type { FiltroDeCreadores as Opciones } from "@/lib/media/tipos-de-parrilla";

/** Un creador, o los de una persona de media. Quien lleva a alguno entra viendo los suyos. */
export function FiltroDeCreadores({ creadores, encargados, propio, orden }: Opciones & { orden?: ReactNode }) {
  const persona = encargados.find(({ id }) => id === propio);
  const opciones = (filas: Opciones["creadores"]) => filas.map(({ id, nombre }) => ({ value: id, label: nombre }));
  return (
    <BarraDeLista
      orden={orden}
      filtros={[
        ...(encargados.length > 0 ? [{
          tipo: "select" as const, nombre: "encargado", etiqueta: "Quién lo lleva", todos: "Todos", opciones: opciones(encargados),
          porDefecto: persona && { valor: persona.id, etiqueta: persona.nombre, valorTodos: "todos" },
        }] : []),
        { tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores", opciones: opciones(creadores) },
      ]}
    />
  );
}
