import { programasInactivosParaAdministrar, programasVisibles } from "@/lib/auth/alcance";
import { operativosEntre } from "@/lib/auth/operacion";
import type { Rol } from "@/lib/auth/roles";
import { usuariosSuplantables } from "@/lib/catalogo/usuarios";
import type { Db } from "@/lib/db/tipos";

/**
 * Lo que el marco de la app (`app/(app)/layout.tsx`: menú y selector de vista) lee de la base, en un cargador que el
 * layout y `tests/consultas-por-pagina.test.ts` importan (contratos.md, «Dónde vive una consulta»). El layout corre en
 * cada página: medirlo junto a la página es lo que muestra que los dos comparten sus lecturas y no las repiten (8-dic:
 * el layout y Mi espacio leían los programas visibles por dos caminos, la misma consulta dos veces).
 */
export async function cargarDatosDelMarco(
  db: Db,
  entrada: { userId: string; rol: Rol | null; operaComoCloser: boolean; puedeCambiarVista: boolean },
) {
  // La nav lista SOLO los programas que esta sesión ve (ADR 0048, ticket 094): la misma función de alcance que el
  // dashboard y el selector, no `programasActivos`.
  const programas = await programasVisibles(entrada.userId, entrada.rol, db);
  const inactivos = await programasInactivosParaAdministrar(entrada.userId, entrada.rol, db);
  // Los programas donde se le ofrecen las tabs de trabajar leads (ADR 0149): gerente, closer y developer, todos los
  // visibles sin consultar nada; quien opera solo por la capacidad, los de su membresía. Esconder no es seguridad: las
  // guardas responden 404 igual.
  const operativos = (await operativosEntre(db, entrada, programas)).map((programa) => programa.slug);
  // Las personas que el developer puede suplantar (ticket 172): solo si de verdad puede cambiar de vista.
  const personas = entrada.puedeCambiarVista ? await usuariosSuplantables(db) : [];
  return { programas, inactivos, operativos, personas };
}
