import { describe, expect, it } from "vitest";
import { claveDelTexto, type GuionExistente } from "@/lib/media/guiones-repetidos";
import { notasDe, revisar, seAnota, type Bloque } from "@/lib/media/revision-de-documento";
import { separarDocumento } from "@/lib/media/separar-documento";

/** Volver a pegar el documento, ya con los minutos: a qué guion le llegan las notas de cada bloque. */
const aqui = (id: string, texto: string, notas: string | null = null): GuionExistente => ({ id, titulo: id, clase: "guion", donde: "aqui", clave: claveDelTexto(texto), video: null, notas });
const bloques = (documento: string): Bloque[] => separarDocumento(documento).map((bloque, i) => ({ ...bloque, id: `${i}` }));
const anotados = (revisados: ReturnType<typeof revisar>) => revisados.filter(seAnota).map((bloque) => [bloque.suyo?.id, notasDe(bloque)]);

describe("las notas al volver a pegar el documento", () => {
  // Falla si con dos guiones iguales las notas de uno llegan al otro, o si uno repetido solo en el documento entra como nuevo.
  it("a cada uno de los iguales le llega lo suyo", () => {
    const documento = bloques("1. Sin título C0001 - 0:10\nHola, soy Ana.\n\n2. Sin título C0002 - 0:20\nHola, soy Ana.");
    expect(anotados(revisar(documento, [aqui("a", "Hola, soy Ana."), aqui("b", "Hola, soy Ana.")]))).toEqual([["a", "C0001 - 0:10"], ["b", "C0002 - 0:20"]]);
    const conUno = revisar(documento, [aqui("a", "Hola, soy Ana.")]);
    expect(anotados(conUno)).toEqual([["a", "C0001 - 0:10"]]);
    expect(conUno[1].repetido).toMatchObject({ id: "a", por: "texto" });
  });

  // Falla si aceptar cambiar unas notas sirve para otras que la persona no vio.
  it("solo cambia las notas que la persona vio", () => {
    const [bloque] = bloques("1. Sin título C0009 - 1:00\nHola, soy Ana.");
    const con = (notas: string, cambiarNotas?: Bloque["cambiarNotas"]) => anotados(revisar([{ ...bloque, cambiarNotas }], [aqui("a", "Hola, soy Ana.", notas)]));
    expect(con("C0001")).toEqual([]);
    expect(con("C0001", { id: "a", notas: "C0001" })).toEqual([["a", "C0009 - 1:00"]]);
    expect(con("C0002", { id: "a", notas: "C0001" })).toEqual([]);
  });
});
