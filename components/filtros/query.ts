export function siguienteQuery(
  actual: URLSearchParams | string,
  cambios: Record<string, string | null>,
): string {
  const params = new URLSearchParams(typeof actual === "string" ? actual : actual.toString());

  for (const [nombre, valor] of Object.entries(cambios)) {
    if (valor === null || valor === "") params.delete(nombre);
    else params.set(nombre, valor);
  }

  params.delete("pagina");
  return params.toString();
}
