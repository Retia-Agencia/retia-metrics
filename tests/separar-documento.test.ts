import { describe, expect, it } from "vitest";
import { buscarRepetido, claveDelTexto, type GuionExistente } from "@/lib/media/guiones-repetidos";
import { partirBloque, separarDocumento, unirBloques, type BloqueDeDocumento } from "@/lib/media/separar-documento";

const resumen = (documento: string) => separarDocumento(documento).map(({ titulo, texto, clase, fuera }) => ({ titulo, texto, clase, fuera }));
const SOLO_SEPARADORA = /^\s*(?:[-–—_*=~•·]\s*){3,}$/;
/** Las palabras de un documento, sin separadoras ni adornos: lo que nunca se puede perder. */
const palabras = (texto: string) => texto.split("\n").filter((linea) => !SOLO_SEPARADORA.test(linea)).join("\n").split(/[\s*_#>•·]+/).filter(Boolean).sort();
const todoLoDe = (bloques: readonly BloqueDeDocumento[]) => palabras(bloques.flatMap(({ encabezado, texto, notas }) => [encabezado, texto, ...notas]).join("\n"));

const DEL_DIA = `Llevar camisa azul

Guion 1: El precio no es el problema
Nadie te dice esto.
1. Hablar rápido
2. No mirar

**Guión 2 - La pausa**
Haz una pausa.
Video 3 veces al día y listo.

Preguntas con respuesta libre:
1. ¿Cuál fue tu peor charla?
2) ¿Qué le dirías a tu yo de 20?

Anuncios
Anuncio 1
Inscríbete hoy.
Ad 2 (para el lunes)
Quedan pocos cupos.
Anuncio 3:`;

describe("separar el documento de guiones", () => {
  // Falla si una lista dentro de un guion lo parte, si una frase con «Video 3» pasa por encabezado, o si cada sección no usa su propia numeración.
  it("reconoce guiones, preguntas y anuncios del mismo documento, y deja a la vista lo que sobra", () => {
    expect(resumen(DEL_DIA)).toEqual([
      { titulo: "Llevar camisa azul", texto: "Llevar camisa azul", clase: "guion", fuera: true },
      { titulo: "El precio no es el problema", texto: "Nadie te dice esto.\n1. Hablar rápido\n2. No mirar", clase: "guion", fuera: false },
      { titulo: "La pausa", texto: "Haz una pausa.\nVideo 3 veces al día y listo.", clase: "guion", fuera: false },
      { titulo: "¿Cuál fue tu peor charla?", texto: "¿Cuál fue tu peor charla?", clase: "pregunta", fuera: false },
      { titulo: "¿Qué le dirías a tu yo de 20?", texto: "¿Qué le dirías a tu yo de 20?", clase: "pregunta", fuera: false },
      { titulo: "Inscríbete hoy", texto: "Inscríbete hoy.", clase: "anuncio", fuera: false },
      { titulo: "Quedan pocos cupos", texto: "Quedan pocos cupos.", clase: "anuncio", fuera: false },
      { titulo: "Anuncio 3", texto: "", clase: "anuncio", fuera: false },
    ]);
  });

  // Falla si una forma habitual de separar deja de reconocerse y todo el día queda como un solo guion.
  it.each([
    ["números", "1. Uno\ncuerpo uno\n2) Dos\ncuerpo dos\n4 - Cuatro\ncuerpo cuatro", ["Uno", "Dos", "Cuatro"]],
    ["números y después anuncios", "1. Uno\ncuerpo uno\n2. Dos\ncuerpo dos\nAnuncio 1: Oferta\nCompra ya.", ["Uno", "Dos", "Oferta"]],
    ["separadoras, con una lista adentro", "Primero de todos.\n---\nTres ideas:\n1. a\n2. b\n3. c\n* * *\nTercero de todos.", ["Primero de todos", "Tres ideas:", "Tercero de todos"]],
    ["números con una separadora suelta en la mitad", "1. Uno\ngancho\n---\ncuerpo\n2. Dos\ncuerpo dos\n3. Tres\ncuerpo tres", ["Uno", "Dos", "Tres"]],
    ["números, con listas numeradas adentro", "1. Uno\nTres ideas:\n1. a\n2. b\n3. c\n2. Dos\nOtras tres:\n1. a\n2. b\n3. c\n3. Tres\ncuerpo tres", ["Uno", "Dos", "Tres"]],
    ["títulos en su propia línea", "El miedo\nTodos lo sentimos alguna vez, y se entrena.\n\nLa mirada\nMirar a los ojos cambia todo lo que dices.", ["El miedo", "La mirada"]],
    ["títulos, con una lista adentro", "El miedo\n\nTodos lo sentimos alguna vez, y se entrena:\n1. Respira\n2. Mira\n\nLa mirada\n\nMirar a los ojos cambia todo lo que dices.", ["El miedo", "La mirada"]],
    ["números que siguen la cuenta de otra sección", "6. Seis\n1. a\n2. b\n7. Siete\n1. a\n2. b", ["Seis", "Siete"]],
    ["«Sin título», con duraciones en una lista", "1. Sin título\nRespira así:\n1. Inhala ~4 s\n2. Exhala ~8 s\n2. Sin título\nOtro guion.", ["Respira así:", "Otro guion."]],
    ["«Sin título», con un renglón que parece sección", "1. Sin título\nTe cuento.\nHistorias de terror\nque pasan en una tarima.\n2. Sin título\nOtro guion.", ["Te cuento.", "Otro guion."]],
    ["preguntas sueltas", "¿Por qué callas?\n\n¿Qué te frena?", ["¿Por qué callas?", "¿Qué te frena?"]],
  ])("separa por %s", (_, documento, titulos) => {
    expect(resumen(documento).map(({ titulo }) => titulo)).toEqual(titulos);
  });

  // Falla si se inventa una estructura: guiones partidos por la mitad que nadie pidió separar.
  it.each([
    ["números que se pueden leer de dos formas", "1. Uno\n2. Dos\n1. a\n2. b\n3. c\n4. d"],
    ["dos listas que repiten sus números", "Tema A\n1. x\n2. y\nTema B\n1. z\n2. w"],
    ["renglones cortos sin puntos", "Hola soy Ana\n\nHoy te cuento algo\n\nque cambió mi manera de hablar\n\ny de vivir"],
    ["un solo guion que trae una lista", "Tres ideas para hoy:\n1. a\n2. b\n3. c"],
    ["un texto corrido", "Un texto corrido. Sin nada.\n\nOtro párrafo."],
  ])("con %s deja un solo bloque completo", (_, documento) => {
    expect(separarDocumento(documento)).toMatchObject([{ encabezado: "", texto: documento, fuera: false }]);
  });

  // Falla si algo de lo pegado desaparece al separar o al unir: la persona no se enteraría.
  it("no pierde texto: ni al separar, ni al unir todo de nuevo", () => {
    const bloques = separarDocumento(DEL_DIA);
    expect(todoLoDe(bloques)).toEqual(palabras(DEL_DIA));
    expect(todoLoDe([bloques.reduce(unirBloques)])).toEqual(palabras(DEL_DIA));
    expect(bloques.flatMap(({ notas }) => notas)).toEqual(["Preguntas con respuesta libre:", "(para el lunes)"]);
  });

  // Falla si partir a mano pierde la segunda parte o crea un guion vacío.
  it("parte un bloque por el cursor, y no por una orilla", () => {
    const [bloque] = separarDocumento("Primera idea. Segunda idea.");
    expect(partirBloque(bloque, 13)?.map(({ titulo, texto }) => [titulo, texto])).toEqual([["Primera idea", "Primera idea."], ["Segunda idea", "Segunda idea."]]);
    expect(partirBloque(bloque, 0)).toBeNull();
    expect(partirBloque(bloque, bloque.texto.length)).toBeNull();
  });

  // Falla si al unir y volver a separar un guion queda con el número en el título («6. Las manos») o con las notas de otro.
  it("al separar los que se unieron, cada uno recupera su título y sus notas", () => {
    const [ojos, manos, voz] = separarDocumento("5. Los ojos C0001 - 0:10\nMira al frente.\n\n6. Las manos C0002 - 0:20\nMuéstralas.\n\n7. La voz C0003 - 0:30\nHabla más bajo.");
    const partir = (bloque: BloqueDeDocumento, aqui: string) => partirBloque(bloque, bloque.texto.indexOf(aqui))!;
    for (const juntos of [unirBloques(unirBloques(ojos, manos), voz), unirBloques(ojos, unirBloques(manos, voz))]) {
      const [primero, resto] = partir(juntos, "6.");
      expect([primero, ...partir(resto, "7.")]).toEqual([ojos, manos, voz]);
      const [conDos, ultimo] = partir(juntos, "7.");
      expect([...partir(conDos, "6."), ultimo]).toEqual([ojos, manos, voz]);
      // Cortado por otra parte, lo que sigue también se lleva sus notas.
      expect(partir(juntos, "Muéstralas")[1].notas).toEqual(["C0003 - 0:30"]);
    }
  });

  // Falla si separar por un punto de una lista saca del guion algo que se dice.
  it("una lista no es un encabezado", () => {
    const [bloque] = separarDocumento("Tres pasos:\n1. Respira\n2. Mira\n3. Suelta los hombros\nY ahora graba.");
    expect(partirBloque(bloque, bloque.texto.indexOf("3."))?.[1].texto).toBe("3. Suelta los hombros\nY ahora graba.");
  });
});

/** La forma en que el equipo escribe el día, con textos inventados. */
const CON_NOTAS = `Ana Prueba, 3 de enero
Total de videos: 5
Total grabados:

1. Sin título (No se grabó) y se reemplazó por otro
sin referente https://www.instagram.com/reel/AAAAA/?igsh=x
Tres cosas antes de hablar:
1. Respira
2. Mira
3. Empieza
CTA: Escribe la palabra VOZ
CTA: C0093 - 3:55

2. Sin títuloCO101
sin referente

instagram.com/reel/BBBBB/
A: Hola.
B: Hola, ¿empezamos?
Este video no está dentro del guión: C0095 - 0:33

3. El nombre que sí tiene
Otros pasos:
2. Dos
3. Tres
4. Sin título CO110 Y C1146
sin referente. https://www.instagram.com/reel/CCCCC/
(No hay guión)
6. Sin título
sin referente https://www.instagram.com/reel/DDDDD/
Cierra la idea.

Stories
1. Un día normal · ⏱️ ~45s
• Gancho: Mira esto.
---
📸 FOTOS (cada una son 3 historias)
2. La sala vacía
• 1 · Expectativa`;

describe("el documento del día con las notas del equipo", () => {
  // Falla si una lista de adentro parte un guion, si una nota del crudo entra a lo que se dice, o si un número que falta no se avisa.
  it("sigue la cuenta del documento, aparta las notas y separa las secciones", () => {
    expect(separarDocumento(CON_NOTAS)).toMatchObject([
      { fuera: true, seccion: "" },
      {
        titulo: "Tres cosas antes de hablar:",
        texto: "Tres cosas antes de hablar:\n1. Respira\n2. Mira\n3. Empieza\nCTA: Escribe la palabra VOZ",
        notas: ["(No se grabó) y se reemplazó por otro", "sin referente https://www.instagram.com/reel/AAAAA/?igsh=x", "CTA: C0093 - 3:55"],
      },
      { texto: "A: Hola.\nB: Hola, ¿empezamos?", notas: ["CO101", "sin referente", "instagram.com/reel/BBBBB/", "Este video no está dentro del guión: C0095 - 0:33"] },
      { titulo: "El nombre que sí tiene", texto: "Otros pasos:\n2. Dos\n3. Tres", notas: [], fuera: false },
      { texto: "", notas: ["CO110 Y C1146", "sin referente. https://www.instagram.com/reel/CCCCC/", "(No hay guión)"], fuera: true },
      { titulo: "Cierra la idea", saltados: [5] },
      { titulo: "Un día normal", texto: "• Gancho: Mira esto.", notas: ["⏱️ ~45s"], seccion: "Stories" },
      { titulo: "La sala vacía", seccion: "Fotos", saltados: [] },
    ]);
  });

  // Falla si una línea pegada desaparece sin quedar ni en el guion ni entre las notas.
  it("no pierde ninguna palabra", () => {
    expect(todoLoDe(separarDocumento(CON_NOTAS))).toEqual(palabras(CON_NOTAS.replace("títuloCO101", "título CO101")));
  });
});

describe("un guion que ya está escrito", () => {
  const existente = (id: string, titulo: string, texto: string, donde: GuionExistente["donde"], video: string | null = null): GuionExistente => ({ id, titulo, donde, clase: "guion", clave: claveDelTexto(texto), video, notas: null });
  const guion = (titulo: string, texto: string, video: string | null = null) => ({ titulo, clave: claveDelTexto(texto), video });

  // Falla si un cambio de tildes o signos lo deja pasar como nuevo, o si uno que solo comparte el título se toma por el mismo.
  it("lo reconoce por su texto aunque cambien tildes y signos, y distingue el que solo comparte título", () => {
    const yaEstan = [existente("a", "Otro nombre", "Haz una pausa, y respira.", "libre"), existente("b", "La mirada", "Un texto viejo", "aqui")];
    expect(buscarRepetido(guion("La mirada", "HAZ UNA PAUSA y respirá"), yaEstan, [])).toMatchObject({ id: "a", donde: "libre", por: "texto" });
    expect(buscarRepetido(guion("La Mirada", "Un texto nuevo"), yaEstan, [])).toMatchObject({ id: "b", por: "titulo" });
    expect(buscarRepetido(guion("Nuevo", "Nuevo"), yaEstan, [guion("Viejo", "¡Nuevo!")])).toMatchObject({ donde: "documento", por: "texto" });
    expect(buscarRepetido(guion("Nuevo", "Nuevo"), yaEstan, [])).toBeNull();
  });

  // Falla si dos versiones con otro cierre u otra cifra se toman por el mismo guion: la corrección se perdería.
  it("distingue dos textos que solo cambian al final o en una cifra", () => {
    const largo = "Un comienzo igual. ".repeat(30);
    expect(claveDelTexto(`${largo}Compra el lunes`)).not.toBe(claveDelTexto(`${largo}Compra el jueve`));
    expect(claveDelTexto("Gana 1,5 %")).not.toBe(claveDelTexto("Gana 15 %"));
  });

  // Falla si dos guiones sin link se toman por el mismo video, o si uno ya escrito desde ese video no se avisa.
  it("lo reconoce por el video de referencia, y sin video no compara", () => {
    const yaEstan = [existente("a", "Uno", "Texto uno", "libre", "instagram:1"), existente("b", "Dos", "Texto dos", "aqui")];
    expect(buscarRepetido(guion("Tres", "Texto tres", "instagram:1"), yaEstan, [])).toMatchObject({ id: "a", por: "video" });
    expect(buscarRepetido(guion("Tres", "Texto tres"), yaEstan, [])).toBeNull();
  });
});
