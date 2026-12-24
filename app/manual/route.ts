import { readFile } from "node:fs/promises";
import path from "node:path";

import { requireSession, respuestaDeError } from "@/lib/auth/guards";
import { AuthorizationError, soloAbreSuPantalla } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";

export const dynamic = "force-dynamic";

/** Sirve el manual comercial a quien tiene sesión, menos a quien solo abre su propia pantalla. */
export async function GET() {
  try {
    if (soloAbreSuPantalla(await rolDeVista(await requireSession()))) throw new AuthorizationError();
    const manual = await readFile(
      path.join(process.cwd(), "docs/manuales/operacion-comercial.html"),
      "utf8",
    );
    const html =
      '<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>\n' +
      manual +
      "\n</html>";

    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 30;
