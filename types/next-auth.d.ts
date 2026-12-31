import type { DefaultSession } from "next-auth";
import type { Rol } from "@/lib/auth/roles";

/**
 * El rol NO se re-declara aca. Era un union escrito a mano que se desincronizo con
 * `ROLES` en cuanto entro `developer` (ticket 024): la sesion y el token seguian
 * creyendo que solo habia dos roles. Una sola definicion por pregunta (ADR 0024).
 */

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      rol: Rol | null;
      operaComoCloser: boolean;
      /** La marca «Solo lectura» de `users` (ADR 0167). Se pregunta con `esDeSoloLectura`, que suma el rol. */
      soloLectura: boolean;
      closerId: string | null;
      alcanceLimitado: boolean;
      /**
       * Presente SOLO cuando un developer está suplantando a un closer ("ver como",
       * ticket 172): el id y el nombre del developer REAL detrás de la vista. Las
       * guardas la ponen al resolver la sesión efectiva; la barra fija de solo lectura
       * y la reja de escritura la leen.
       */
      suplantadoPor?: { id: string; nombre: string };
    } & DefaultSession["user"];
  }
}

/**
 * Ojo: `next-auth/jwt` solo re-exporta `@auth/core/jwt`, y augmentar un modulo que
 * re-exporta no toca la interfaz original. Hay que augmentar el modulo de origen.
 */
declare module "@auth/core/jwt" {
  interface JWT {
    usuarioId?: string;
    rol?: Rol;
    operaComoCloser?: boolean;
    soloLectura?: boolean;
    closerId?: string | null;
    alcanceLimitado?: boolean;
  }
}
