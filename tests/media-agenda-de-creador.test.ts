import { describe, expect, it } from "vitest";
import { agendaDeCreador, type PiezaDeAgenda } from "@/lib/media/agenda-de-creador";
import type { Norma } from "@/lib/media/espacios-del-dia";
import type { ClaseDeContenido } from "@/lib/media/semana";
import { saludDePublicacion } from "@/lib/media/salud-de-publicacion";

// 2026-12-07 es lunes.
const LUNES = "2026-12-07";
const MARTES = "2026-12-08";
const MIERCOLES = "2026-12-09";
const DOMINGO = "2026-12-13";
const ANTES = new Date("2026-12-01T15:00:00Z");

const TIPOS = new Map<string, ClaseDeContenido>([
  ["organico", "se_edita"],
  ["venta", "se_edita"],
  ["carrusel", "se_disena"],
  ["historia", "la_sube_el_creador"],
]);

const norma = (desde: string, espacios: Record<string, string>): Norma => ({
  desde,
  hasta: null,
  espacios: Object.entries(espacios).map(([id, tipoId], i) => ({
    id,
    nombre: id,
    hora: `${10 + i}:00`,
    tipoPorDia: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((dia) => [dia, tipoId])),
  })),
});
const UN_ORGANICO_AL_DIA = norma("2026-11-01", { manana: "organico" });

const guionada = (id: string, cambios: Partial<PiezaDeAgenda> = {}): PiezaDeAgenda => ({
  id, tipoId: "organico", fechaPublicacion: null, espacioId: null, ordenEnCola: null,
  crudoUrl: null, enviadaEn: null, editadaEn: null, aprobadaEn: null, publicadaEn: null, ...cambios,
});
const grabada = (id: string, cambios: Partial<PiezaDeAgenda> = {}) => guionada(id, { crudoUrl: "https://example.com/crudo", ...cambios });
const aprobada = (id: string, cambios: Partial<PiezaDeAgenda> = {}) => grabada(id, { aprobadaEn: ANTES, ...cambios });

const agenda = (piezas: PiezaDeAgenda[], cambios: Partial<Parameters<typeof agendaDeCreador<PiezaDeAgenda>>[0]> = {}) =>
  agendaDeCreador({
    desde: LUNES,
    hasta: DOMINGO,
    hoy: LUNES,
    normas: [UN_ORGANICO_AL_DIA],
    cambios: [],
    piezas,
    tipos: TIPOS,
    reglas: { diasParaPublicar: 1, siFaltaTipo: "usar_otro" },
    capacidades: [{ editorId: "a", videosPorDia: 1, diasQueEdita: [1, 2, 3, 4, 5], rigeDesde: "2026-11-01" }],
    entregadasHoy: new Map(),
    ...cambios,
  });

/** Por día, «espacio estado pieza». */
const resumen = ({ dias }: ReturnType<typeof agenda>) =>
  Object.fromEntries(dias.map(({ dia, espacios }) => [dia, espacios.map((e) => [e.id, e.estado, e.pieza?.id].filter(Boolean).join(" "))]));

describe("agendaDeCreador", () => {
  // Falla si la fila se reparte antes que lo movido a mano, o si le vuelve a dar esa pieza a otro espacio.
  it("la fila no desplaza a la movida a mano ni la repite", () => {
    const piezas = [aprobada("a"), aprobada("b"), aprobada("z", { fechaPublicacion: LUNES, espacioId: "manana" })];
    expect(resumen(agenda(piezas))).toMatchObject({
      [LUNES]: ["manana aprobada z"],
      [MARTES]: ["manana aprobada a"],
      [MIERCOLES]: ["manana aprobada b"],
      "2026-12-10": ["manana vacio"],
    });
  });

  // Falla si una pieza queda amarrada a un espacio que ya no existe: no se vería en ninguna parte de la parrilla.
  it("quitar el espacio devuelve la pieza a la fila, aunque su día quede después del rango", () => {
    const movida = [aprobada("a", { fechaPublicacion: DOMINGO, espacioId: "tarde" })];
    expect(resumen(agenda(movida, { hasta: MARTES }))).toEqual({ [LUNES]: ["manana aprobada a"], [MARTES]: ["manana vacio"] });
  });

  // Falla si la fecha que puso una persona se pierde sin avisar cuando ese día no hay dónde ponerla.
  it("con fecha y sin espacio toma uno de su clase ese día; si no hay se ve aparte, y si ya pasó queda atrasada", () => {
    const resultado = agenda([
      aprobada("video", { tipoId: "venta", fechaPublicacion: MARTES }),
      aprobada("carrusel", { tipoId: "carrusel", fechaPublicacion: MARTES }),
      aprobada("vieja", { fechaPublicacion: "2026-12-04", espacioId: "manana" }),
    ]);
    expect(resumen(resultado)).toMatchObject({ [LUNES]: ["manana vacio"], [MARTES]: ["manana aprobada video"] });
    expect(resultado.dias[1].sinEspacio.map((pieza) => pieza.id)).toEqual(["carrusel"]);
    expect(resultado.atrasadas.map((pieza) => pieza.id)).toEqual(["vieja"]);
  });

  // Falla si lo publicado se busca solo en los espacios que rigen hoy: una norma nueva reescribiría lo que ya salió.
  it("una norma nueva no mueve lo publicado, y los días pasados no se llenan", () => {
    const viernes = "2026-12-04";
    const publicada = { publicadaEn: ANTES, espacioId: "manana" };
    const resultado = agenda(
      [aprobada("ayer", { ...publicada, fechaPublicacion: viernes }), aprobada("hoy", { ...publicada, fechaPublicacion: LUNES }), aprobada("a")],
      { desde: viernes, hasta: LUNES, normas: [UN_ORGANICO_AL_DIA, norma(LUNES, { noche: "venta", creador: "historia" })] },
    );
    expect(resumen(resultado)).toEqual({
      [viernes]: ["manana publicada ayer"],
      "2026-12-05": ["manana no_salio"],
      "2026-12-06": ["manana no_salio"],
      [LUNES]: ["manana publicada hoy", "noche aprobada a", "creador lo_sube_el_creador"],
    });
  });

  // Falla si una pieza sin su espacio desaparece, si la que ya esperaba en la fila se cae de ella al pasar su fecha, o si una publicada en un espacio que no hubo le quita el suyo a otra.
  it("la que pierde su espacio sigue en la fila aunque su fecha pase; si no puede esperar ahí, se ve en su día", () => {
    const resultado = agenda([
      aprobada("cerrado", { fechaPublicacion: MIERCOLES, espacioId: "noche" }),
      aprobada("cerrado-ayer", { fechaPublicacion: "2026-12-04", espacioId: "noche" }),
      aprobada("publicada-antes", { fechaPublicacion: "2026-12-03", publicadaEn: ANTES }),
      aprobada("se-lo-ganaron", { fechaPublicacion: "2026-12-03", espacioId: "manana" }),
      guionada("sin-crudo", { fechaPublicacion: MIERCOLES, espacioId: "noche" }),
      grabada("otra-clase", { tipoId: "carrusel", fechaPublicacion: MIERCOLES, espacioId: "manana" }),
      aprobada("a-mano", { fechaPublicacion: LUNES, espacioId: "manana" }),
      aprobada("publicada-hoy", { fechaPublicacion: LUNES, espacioId: "noche", publicadaEn: ANTES }),
    ]);
    expect(resumen(resultado)).toMatchObject({
      [LUNES]: ["manana aprobada a-mano"],
      [MARTES]: ["manana aprobada cerrado"],
      [MIERCOLES]: ["manana aprobada cerrado-ayer"],
      "2026-12-10": ["manana aprobada se-lo-ganaron"],
    });
    expect(resultado.dias.slice(0, 3).map((dia) => dia.sinEspacio.map((pieza) => pieza.id))).toEqual([["publicada-hoy"], [], ["otra-clase", "sin-crudo"]]);
    expect(resultado.atrasadas).toEqual([]);
  });

  // Falla si un solo video por aprobar aparece como la causa de todos los espacios vacíos.
  it("cada pieza explica un solo espacio vacío", () => {
    const normas = [norma("2026-11-01", { manana: "organico", tarde: "organico", noche: "organico" })];
    const piezas = [grabada("por-editar"), grabada("por-aprobar", { editadaEn: new Date("2026-12-07T15:00:00Z") })];
    expect(agenda(piezas, { normas }).dias[0].espacios.map(({ falta, espera }) => [falta, espera?.id])).toEqual([
      ["aprobacion", "por-aprobar"], ["edicion", "por-editar"], ["grabacion", undefined],
    ]);
  });

  // Falla si se calcula desde el inicio del rango: la semana entrante mostraría las piezas que ya se gastan en esta.
  it("un rango que empieza en el futuro da lo mismo que ese pedazo del que empieza hoy, sin importar el orden de las filas", () => {
    const piezas = [
      ...["a", "b", "c"].map((id) => aprobada(id)),
      grabada("d", { enviadaEn: ANTES, ordenEnCola: 2 }),
      grabada("e", { enviadaEn: ANTES, ordenEnCola: 1 }),
      grabada("f", { editadaEn: ANTES }),
      aprobada("g", { tipoId: "venta" }),
    ];
    const completa = agenda(piezas);
    expect(resumen(completa)).toMatchObject({ "2026-12-10": ["manana en_camino f"], "2026-12-11": ["manana en_camino e"] });
    expect(agenda([...piezas].reverse(), { desde: MIERCOLES }).dias).toEqual(completa.dias.slice(2));
  });
});

describe("saludDePublicacion", () => {
  const salud = (...args: Parameters<typeof agenda>) => saludDePublicacion(agenda(...args));

  // Falla si toda parrilla vacía pide grabar: con crudos de sobra o videos sin aprobar, grabar más no llena nada.
  it("dice qué falta de verdad: que la edición alcance, aprobar o grabar", () => {
    const normas = [norma("2026-11-01", { diseno: "carrusel", manana: "organico", noche: "organico" })];
    const aprobadas = ["a", "b"].map((id) => aprobada(id));
    const crudos = (tipoId: string) => ["m", "n", "o", "p", "q"].map((id) => grabada(id, { tipoId }));
    const editadaHoy = grabada("r", { editadaEn: new Date("2026-12-07T15:00:00Z") });
    const con = (piezas: PiezaDeAgenda[], siFaltaTipo: "usar_otro" | "dejar_vacio" = "usar_otro") =>
      salud(piezas, { normas, reglas: { diasParaPublicar: 1, siFaltaTipo } });

    expect(con([...aprobadas, ...crudos("organico")])).toEqual({ hayHasta: LUNES, vacio: { dia: MARTES, hora: "12:00", falta: "edicion" } });
    expect(con([aprobada("a"), editadaHoy, ...crudos("organico")])).toMatchObject({ hayHasta: null, vacio: { dia: LUNES, falta: "aprobacion" } });
    expect(con(aprobadas)).toMatchObject({ vacio: { dia: MARTES, hora: "11:00", falta: "grabacion" } });
    // Lo que no puede ir en ese espacio no cuenta como material.
    expect(con([...aprobadas, ...crudos("venta")], "dejar_vacio")).toMatchObject({ vacio: { dia: MARTES, falta: "grabacion" } });
  });

  // Falla si una pieza puesta a mano que no llega a tiempo pasa por espacio lleno: la salud diría que ese día está cubierto.
  it("una pieza puesta a mano conserva su espacio, pero si no llega a tiempo el espacio sigue faltando", () => {
    const enSuDia = { fechaPublicacion: LUNES, espacioId: "manana" };
    const enEdicion = [grabada("z", enSuDia), aprobada("a")];
    expect(agenda(enEdicion).dias[0].espacios[0]).toMatchObject({ estado: "en_camino", pieza: { id: "z" }, listaEl: MARTES, falta: "edicion" });
    expect(salud(enEdicion).vacio).toMatchObject({ dia: LUNES, falta: "edicion" });
    expect(salud([guionada("z", enSuDia), aprobada("a")]).vacio).toMatchObject({ dia: LUNES, falta: "grabacion" });
  });
});
