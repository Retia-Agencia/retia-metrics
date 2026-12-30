import { Enlace } from "@/components/enlace";
import { fechaCorta, num } from "@/lib/format";
import type { PiezaConResultado } from "@/lib/media/cargar-resultados";
import { hrefDeFicha, hrefDeInicio } from "@/lib/media/pestanas";
import { nombresDeRedes } from "@/lib/media/redes";
import { nombreDelMes } from "@/lib/queries/metas";
import { EnlaceExterno } from "./dialogo-de-media";
import { Bloque, Vacio } from "./piezas-para-editar";

const enlace = "text-marca-texto underline underline-offset-4";

/** Una fila por pieza publicada en el mes. El nombre abre el video; si salió en varias redes, hay un enlace por red. */
export function ResultadosDeMedia({ piezas, mes, ultimoMes }: { piezas: PiezaConResultado[]; mes: string; ultimoMes: { nombre: string; href: string } | null }) {
  if (piezas.length === 0) return <SinPiezas mes={mes} ultimoMes={ultimoMes} />;
  return (
    <Bloque titulo={piezas.length === 1 ? "1 pieza publicada" : `${num(piezas.length)} piezas publicadas`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="py-1 pr-2 font-medium">Pieza</th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">Leads</th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">Citas</th>
            <th scope="col" className="py-1 text-right font-medium">Ventas</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {piezas.map((pieza) => <Fila key={pieza.id} pieza={pieza} />)}
        </tbody>
      </table>
      <div className="max-w-prose space-y-2 pt-2 text-xs text-muted-foreground">
        <p>
          «Leads» son las personas que llenaron el formulario desde el link de la pieza, una sola vez por correo. «Citas» y «Ventas» son las que salieron de esos formularios; una cita cancelada o reagendada no cuenta.
        </p>
        <p>
          Se cuenta todo lo que trajo la pieza hasta hoy, aunque haya llegado en otro mes: por eso no es la cifra del Hub, que mira un periodo. Quien llegó sin usar el link de la pieza no aparece aquí.
        </p>
        {piezas.some(({ trajo }) => trajo === null) ? <p>«—» es una pieza sin link propio, porque se creó cuando su creador no tenía programa: no se puede medir.</p> : null}
      </div>
    </Bloque>
  );
}

function Fila({ pieza: { id, nombre, creadorId, creador, tipo, dia, redes, trajo } }: { pieza: PiezaConResultado }) {
  const conVideo = redes.filter((red) => red.publicadaUrl);
  const sinVideo = redes.filter((red) => !red.publicadaUrl);
  return (
    <tr className="align-top">
      <th scope="row" className="py-2 pr-2 text-left font-medium break-words">
        {conVideo.length === 1 ? <EnlaceExterno href={conVideo[0].publicadaUrl!}>{nombre}</EnlaceExterno> : nombre}
        <span className="block text-xs font-normal text-muted-foreground">{creador} · {tipo} · {fechaCorta(dia)}</span>
        {conVideo.length > 1 ? (
          <span className="flex flex-wrap gap-x-3">{conVideo.map(({ red, publicadaUrl }) => <EnlaceExterno key={red} href={publicadaUrl!}>{red}</EnlaceExterno>)}</span>
        ) : null}
        {sinVideo.length === 0 ? null : (
          <span className="block text-xs font-normal text-muted-foreground">
            Falta el link del video{redes.length > 1 ? ` en ${nombresDeRedes(sinVideo)}` : ""}.{" "}
            <Enlace precarga="al-pasar" href={hrefDeFicha(creadorId, id)} aria-label={`Agregar el link del video de ${nombre}`} className={enlace}>Agregarlo</Enlace>
          </span>
        )}
      </th>
      {[trajo?.leads, trajo?.citas, trajo?.ventas].map((cuantos, i) => (
        <td key={i} className="py-2 pr-2 text-right tabular-nums last:pr-0">{cuantos === undefined ? "—" : num(cuantos)}</td>
      ))}
    </tr>
  );
}

function SinPiezas({ mes, ultimoMes }: { mes: string; ultimoMes: { nombre: string; href: string } | null }) {
  if (ultimoMes) {
    return (
      <Vacio>
        No hay piezas publicadas en {nombreDelMes(mes)}. <Enlace precarga="al-pasar" href={ultimoMes.href} className={enlace}>Ver {ultimoMes.nombre}</Enlace>, el último mes con publicaciones.
      </Vacio>
    );
  }
  return (
    <Bloque titulo="Todavía no hay piezas publicadas" descripcion="Ninguna de los creadores de esta vista. Para que una pieza aparezca aquí con lo que trajo:">
      <ol className="max-w-prose list-decimal space-y-2 pl-5 text-sm">
        <li>El día que la publiques, copia su link en <Enlace precarga="al-pasar" href={hrefDeInicio({})} className={enlace}>Inicio</Enlace> y ponlo en la publicación. Cada lead que entre por ese link queda contado en la pieza.</li>
        <li>Márcala con «Ya publiqué». Desde ese momento sale aquí, en el mes en que se publicó.</li>
        <li>Pega el link del video publicado: el nombre de la pieza lo abre.</li>
      </ol>
    </Bloque>
  );
}
