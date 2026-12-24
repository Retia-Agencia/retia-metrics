/** Los minutos del crudo: la persona los escribe como los lee en el video («12:05» o «1:02:05») y se guardan en segundos. */

/** Para el `pattern` del campo: mm:ss o h:mm:ss. */
export const PATRON_DE_MINUTOS = "\\s*(\\d{1,2}:[0-5]\\d|\\d{1,3}):[0-5]\\d\\s*";

/** Nulo si está vacío. El texto ya pasó por `PATRON_DE_MINUTOS`. */
export function aSegundos(texto: string): number | null {
  if (texto.trim() === "") return null;
  return texto.split(":").reduce((total, parte) => total * 60 + Number(parte), 0);
}

export function aMinutos(segundos: number): string {
  const dos = (n: number) => String(n).padStart(2, "0");
  const horas = Math.floor(segundos / 3600);
  const minutos = Math.floor((segundos % 3600) / 60);
  const resto = dos(segundos % 60);
  return horas > 0 ? `${horas}:${dos(minutos)}:${resto}` : `${dos(minutos)}:${resto}`;
}

/** El tramo del crudo que es de una pieza; nulo si no se anotó dónde empieza. */
export function textoDelTramo(desdeSeg: number | null, hastaSeg: number | null): string | null {
  if (desdeSeg === null) return null;
  return hastaSeg === null ? `Desde el minuto ${aMinutos(desdeSeg)}` : `Del minuto ${aMinutos(desdeSeg)} al ${aMinutos(hastaSeg)}`;
}
