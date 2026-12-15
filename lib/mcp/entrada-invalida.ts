import { z } from "zod";

/**
 * Cómo responde el MCP a una entrada que no cumple su esquema, sea de una herramienta o de una acción: en español, con el
 * campo, el formato y un ejemplo, y nunca con el esquema entero. Un campo con mensaje propio en su esquema lo conserva
 * (zod lo antepone a este mapa) y recibe, si cabe, el fragmento del esquema de ese campo como formato.
 */

/** Lo que la base rechaza por tamaño (un monto o número que no cabe en su columna): es un valor de la persona, no una falla interna. */
export const MENSAJE_DE_DESBORDE = "Un monto o número de la entrada es demasiado grande para guardarse. Revisa los valores y vuelve a intentar.";

/** Otra transacción ganó las mismas filas (`esChoqueDeCambios`): la que perdió se deshizo entera. */
export const MENSAJE_DE_CHOQUE = "Otro cambio estaba usando estos mismos datos en ese momento y este no se aplicó. Espera unos segundos y prepáralo de nuevo.";

const TOPE_DE_OPCIONES = 30;
const TOPE_DEL_FRAGMENTO = 300;

const TIPOS: Record<string, string> = {
  string: "texto entre comillas, por ejemplo \"abc\"",
  number: "un número, por ejemplo 10",
  int: "un número entero, por ejemplo 10",
  boolean: "true o false",
  array: "una lista, por ejemplo [\"a\", \"b\"]",
  object: "un objeto, por ejemplo {\"clave\": \"valor\"}",
  record: "un objeto, por ejemplo {\"clave\": \"valor\"}",
  null: "null",
  date: "una fecha",
};

const FORMATOS: Record<string, string> = {
  uuid: "un identificador uuid, por ejemplo 00000000-0000-4000-8000-000000000000",
  guid: "un identificador uuid, por ejemplo 00000000-0000-4000-8000-000000000000",
  datetime: "un instante ISO 8601, por ejemplo 2026-12-14T15:00:00Z",
  date: "una fecha AAAA-MM-DD, por ejemplo 2026-12-14",
  time: "una hora HH:MM, por ejemplo 15:00",
  email: "un correo, por ejemplo nombre@ejemplo.com",
  url: "un enlace, por ejemplo https://ejemplo.com",
};

function tipoDe(valor: unknown): string {
  if (valor === null) return "null";
  if (Array.isArray(valor)) return "una lista";
  return { string: "texto", number: "un número", boolean: "true o false", object: "un objeto" }[typeof valor as string] ?? typeof valor;
}

function opciones(valores: readonly unknown[]): string {
  const visibles = valores.slice(0, TOPE_DE_OPCIONES).map((valor) => String(valor)).join(", ");
  return valores.length > TOPE_DE_OPCIONES ? `${visibles} y ${valores.length - TOPE_DE_OPCIONES} más` : visibles;
}

function plural(cantidad: number | bigint, singular: string, varios: string): string {
  return `${cantidad} ${Number(cantidad) === 1 ? singular : varios}`;
}

function tamano(issue: { origin: string; inclusive?: boolean }, limite: number | bigint, minimo: boolean): string {
  const cota = minimo ? (issue.inclusive === false ? "más de" : "al menos") : (issue.inclusive === false ? "menos de" : "como máximo");
  if (issue.origin === "string") return `debe tener ${cota} ${plural(limite, "carácter", "caracteres")}.`;
  if (issue.origin === "array" || issue.origin === "set") return `debe tener ${cota} ${plural(limite, "elemento", "elementos")}.`;
  const relacion = minimo
    ? (issue.inclusive === false ? "mayor que" : "mayor o igual a")
    : (issue.inclusive === false ? "menor que" : "menor o igual a");
  return `debe ser ${relacion} ${limite}.`;
}

/** El mapa de zod: la frase que sigue a «El campo «x»», o la oración completa para una clave que sobra. */
function enEspanol(issue: z.core.$ZodRawIssue): string {
  switch (issue.code) {
    case "invalid_type": {
      const esperado = TIPOS[issue.expected] ?? issue.expected;
      return issue.input === undefined
        ? `es obligatorio y falta: espera ${esperado}.`
        : `espera ${esperado} y llegó ${tipoDe(issue.input)}.`;
    }
    case "too_small":
      return tamano(issue, issue.minimum, true);
    case "too_big":
      return tamano(issue, issue.maximum, false);
    case "invalid_format": {
      if (issue.format === "regex" && "pattern" in issue) return `debe tener el formato ${String(issue.pattern)}.`;
      if (issue.format === "starts_with" && "prefix" in issue) return `debe empezar por «${String(issue.prefix)}».`;
      if (issue.format === "ends_with" && "suffix" in issue) return `debe terminar en «${String(issue.suffix)}».`;
      if (issue.format === "includes" && "includes" in issue) return `debe contener «${String(issue.includes)}».`;
      return `debe ser ${FORMATOS[issue.format] ?? `de formato ${issue.format}`}.`;
    }
    case "invalid_value":
      return issue.values.length === 1
        ? `debe ser ${JSON.stringify(issue.values[0])}.`
        : `debe ser uno de: ${opciones(issue.values)}.`;
    case "unrecognized_keys": {
      const forma = issue.inst && "shape" in issue.inst ? Object.keys(issue.inst.shape as object) : [];
      const sobran = issue.keys.map((clave) => `«${clave}»`).join(", ");
      const validos = forma.length > 0 ? ` Campos válidos: ${forma.join(", ")}.` : "";
      return `${issue.keys.length === 1 ? `El campo ${sobran} no existe` : `Los campos ${sobran} no existen`} en esta entrada.${validos}`;
    }
    case "invalid_union": {
      const discriminantes: unknown[] = Array.isArray(issue.options) ? issue.options : [];
      if (issue.discriminator && discriminantes.length > 0) return `necesita «${issue.discriminator}» con uno de: ${opciones(discriminantes)}.`;
      // Cada rama ya trae su propio mensaje (este mapa o el del esquema): se ofrecen todas.
      const formas = issue.errors.flatMap((rama) => rama[0] ? [rama[0].message.replace(/\.$/, "")] : []);
      return formas.length > 0
        ? `no coincide con ninguna forma aceptada: ${formas.map((forma, i) => `(${i + 1}) ${forma}`).join("; ")}.`
        : "no coincide con ninguna forma aceptada.";
    }
    case "not_multiple_of":
      return `debe ser múltiplo de ${issue.divisor}.`;
    case "invalid_key":
      return "tiene una clave que no es válida.";
    case "invalid_element":
      return "tiene un elemento que no es válido.";
    default:
      return "no es válido.";
  }
}

/** El esquema JSON de un campo de primer nivel, solo si es pequeño y no es un objeto entero (eso sería volcar el esquema). */
function fragmentoDelCampo(esquema: z.ZodType, ruta: readonly PropertyKey[]): string | null {
  if (ruta.length !== 1 || !(esquema instanceof z.ZodObject)) return null;
  const campo = (esquema.shape as Record<string, z.ZodType | undefined>)[String(ruta[0])];
  if (!campo) return null;
  const fragmento = z.toJSONSchema(campo, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete fragmento.$schema;
  delete fragmento.description;
  const texto = JSON.stringify(fragmento);
  // Una unión (anyOf) o un patrón es el esquema por dentro, no un formato que un humano lea.
  if (/"(properties|items|anyOf|oneOf|allOf|pattern)"/.test(texto)) return null;
  return texto.length <= TOPE_DEL_FRAGMENTO && texto !== "{}" ? texto : null;
}

/** Los valores fijos de un campo unión (sus atajos), en palabras: el esquema JSON nunca sale, pero quien llamó necesita saber qué vale. */
function valoresDeUnion(esquema: z.ZodType, ruta: readonly PropertyKey[]): string | null {
  if (ruta.length !== 1 || !(esquema instanceof z.ZodObject)) return null;
  let campo = (esquema.shape as Record<string, z.ZodType | undefined>)[String(ruta[0])];
  if (campo instanceof z.ZodOptional) campo = campo.unwrap() as z.ZodType;
  if (!(campo instanceof z.ZodUnion)) return null;
  const fijos = (campo.options as z.ZodType[]).flatMap((rama) => (rama instanceof z.ZodEnum ? rama.options.map(String) : []));
  return fijos.length > 0 ? ` Valores válidos: ${opciones(fijos)}, o la otra forma indicada.` : null;
}

export type AnalisisDeEntrada<T> =
  | { success: true; data: T }
  | { success: false; error: z.ZodError; mensaje: string };

/**
 * Valida con el mapa en español y, si falla, arma el mensaje del primer problema: el campo, qué espera y un ejemplo (de
 * `ejemplo`, el de la acción, si trae ese campo). El `error` de zod sigue disponible para la bitácora (`codigoDeEntradaInvalida`).
 */
export function analizarEntrada<S extends z.ZodType>(
  esquema: S,
  datos: unknown,
  ejemplo?: Readonly<Record<string, unknown>>,
): AnalisisDeEntrada<z.output<S>> {
  const propios = new Set<string>();
  const analisis = esquema.safeParse(datos, {
    error: (issue) => {
      const mensaje = enEspanol(issue);
      propios.add(mensaje);
      return mensaje;
    },
  });
  if (analisis.success) return { success: true, data: analisis.data };
  const [primero] = analisis.error.issues;
  const ruta = primero.path.map(String).join(".");
  let mensaje: string;
  if (primero.code === "unrecognized_keys") {
    mensaje = ruta ? `En «${ruta}»: ${primero.message}` : primero.message;
  } else if (propios.has(primero.message)) {
    mensaje = `El campo «${ruta || "entrada"}» ${primero.message}`;
  } else {
    const fragmento = fragmentoDelCampo(esquema, primero.path);
    mensaje = `${primero.message.replace(/\.?$/, ".")} (campo «${ruta || "entrada"}»${fragmento ? `; formato: ${fragmento}` : ""})`;
    mensaje += valoresDeUnion(esquema, primero.path) ?? "";
  }
  const raiz = primero.path[0];
  if (ejemplo && typeof raiz === "string" && raiz in ejemplo) mensaje += ` Ejemplo: "${raiz}": ${JSON.stringify(ejemplo[raiz])}.`;
  const demas = analisis.error.issues.slice(1);
  if (demas.length > 0) {
    // Todos a la vez: quien llama corrige la entrada completa en un solo intento, no de a un campo por vuelta.
    const lista = demas.map((issue) => {
      const donde = issue.path.map(String).join(".") || "entrada";
      if (issue.code === "unrecognized_keys") return issue.message.replace(/\.$/, "");
      return propios.has(issue.message) ? `«${donde}» ${issue.message.replace(/\.$/, "")}` : `«${donde}»: ${issue.message.replace(/\.$/, "")}`;
    });
    mensaje += ` ${demas.length === 1 ? "También falla" : `También fallan ${demas.length} campos`}: ${lista.join("; ")}.`;
  }
  return { success: false, error: analisis.error, mensaje };
}

/** El texto en inglés que zod pone cuando el esquema no trae mensaje propio (su locale por defecto). */
const MENSAJE_DE_ZOD = /^(Invalid|Too (small|big)|Unrecognized|Expected|Required)\b/;

/**
 * Un ZodError que ya ocurrió (un `.parse` dentro de una acción) en el mismo español que `analizarEntrada`. Sus problemas ya
 * no traen el valor que llegó, así que un tipo equivocado dice solo qué espera.
 */
export function mensajeDeErrorDeZod(error: z.ZodError): string {
  const [primero] = error.issues;
  if (!primero) return "La entrada no es válida.";
  const ruta = primero.path.map(String).join(".") || "entrada";
  if (!MENSAJE_DE_ZOD.test(primero.message)) return `${primero.message.replace(/\.?$/, ".")} (campo «${ruta}»)`;
  if (primero.code === "unrecognized_keys") return enEspanol(primero as z.core.$ZodRawIssue);
  const frase = primero.code === "invalid_type"
    ? `espera ${TIPOS[primero.expected] ?? primero.expected}.`
    : enEspanol(primero as z.core.$ZodRawIssue);
  return `El campo «${ruta}» ${frase}`;
}
