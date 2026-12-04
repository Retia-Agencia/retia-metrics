import { Cifra } from "@/components/cifra-con-lista";
import { Enlace } from "@/components/enlace";
import { Tabla } from "@/components/dashboard/piezas";
import { Button } from "@/components/ui/button";
import { urlConSeccion } from "@/components/layout/pestanas";
import { RUTA_HUB_TODOS } from "@/lib/nav";
import type { CifraDeMetrica } from "@/lib/metricas/cifra";

export function ComparativoPorPrograma<T extends { programa: { id: string; slug: string; nombre: string } }>({
  programas, columnas, busqueda,
}: {
  programas: readonly T[];
  columnas: readonly { titulo: string; celda: (programa: T) => CifraDeMetrica | null }[];
  busqueda: Record<string, string | string[] | undefined>;
}) {
  // Con muchas columnas la tabla desliza en móvil: cada cabecera lleva aire a la izquierda para no pegarse a la anterior.
  return (
    <div className="[&_th]:align-bottom [&_th:not(:first-child)]:pl-4">
    <Tabla cabeceras={["Programa", ...columnas.map((columna) => columna.titulo)]}>
      {programas.map((fila) => (
        <tr key={fila.programa.id}>
          <td className="whitespace-nowrap py-3">
            <Button variant="link" nativeButton={false} render={<Enlace precarga="al-pasar" href={urlConSeccion(RUTA_HUB_TODOS, busqueda, fila.programa.slug, { parametro: "programa" })} />}>
              {fila.programa.nombre}
            </Button>
          </td>
          {columnas.map((columna, indice) => {
            const cifra = columna.celda(fila);
            return <td key={indice} className="whitespace-nowrap py-2 text-right">{cifra ? <Cifra cifra={cifra} tamano="celda" /> : "—"}</td>;
          })}
        </tr>
      ))}
    </Tabla>
    </div>
  );
}
