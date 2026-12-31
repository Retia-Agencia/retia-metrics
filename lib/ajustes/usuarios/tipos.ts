import type { Rol } from "@/lib/auth/roles";

/** Un usuario tal como lo pinta la pantalla de Usuarios: el cargador lo arma y el componente solo lo muestra. */
export interface UsuarioVista {
  id: string;
  email: string;
  nombre: string | null;
  rol: Rol;
  operaComoCloser: boolean;
  soloLectura: boolean;
  closerId: string | null;
  activo: boolean;
  /** Programas donde tiene membresia activa. */
  programas: string[];
  /** Alcance explicito cuando el rol lo configura (`tieneAlcanceConfigurable`); vacio = todos. */
  programasQueVe: string[];
  whatsapps: string[];
  /** Instante de creacion, ISO. */
  creadoEn: string;
  conexionesIa: Array<{
    id: string;
    clienteNombre: string;
    scopeEtiqueta: string;
    creado: string;
    ultimoUso: string;
    vence: string;
  }>;
}
