import type { ACCIONES } from "@/lib/mcp/acciones";
import type { ClaveRegistrada } from "@/lib/metricas/registro";
import type { ClaveDeConcepto } from "@/lib/vocabulario-metricas";

type ClaveDeAccionMcp = (typeof ACCIONES)[number]["clave"];

export type CoberturaDeServerAction =
  | { clase: "expuesta"; accion: ClaveDeAccionMcp }
  | { clase: "pendiente"; grupo: "operacion" | "configuracion"; capacidad: string }
  | { clase: "fuera"; razon: string }
  | { clase: "lectura"; herramienta: string | null; razon?: string };

type ClaveDeServerAction = `${string}#${string}`;

/**
 * Inventario exhaustivo de la frontera de escritura/lectura de la app frente al MCP.
 * La clave conserva archivo y exportación porque hay nombres repetidos en pantallas distintas.
 */
export const COBERTURA_MCP = {
  "app/oauth/autorizar/acciones.ts#permitirConexion": { clase: "fuera", razon: "El consentimiento OAuth siempre queda fuera del MCP." },
  "app/oauth/autorizar/acciones.ts#cancelarConexion": { clase: "fuera", razon: "El consentimiento OAuth siempre queda fuera del MCP." },

  "app/(app)/media/acciones.ts#crearCreadorAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear una persona creadora de contenido." },
  "app/(app)/media/acciones.ts#editarCreadorAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Editar una persona creadora de contenido." },
  "app/(app)/media/acciones.ts#crearTipoDePiezaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear un tipo de pieza de contenido." },
  "app/(app)/media/acciones.ts#crearPiezaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear una pieza de contenido." },
  "app/(app)/media/acciones.ts#crearLinkFijoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear un enlace fijo de una persona creadora." },
  "app/(app)/media/acciones.ts#editarPiezaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Editar una pieza de contenido." },
  "app/(app)/media/acciones.ts#marcarPublicadaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Marcar una pieza de contenido como publicada." },
  "app/(app)/media/acciones.ts#descartarPiezaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Descartar una pieza de contenido." },

  "app/(app)/p/[programa]/hub/acciones-graficas.ts#detalleDePuntoAccion": { clase: "lectura", herramienta: "consultar_metrica" },
  "app/(app)/p/[programa]/hub/acciones-tabla-semanal.ts#evidenciaDeCeldaSemanalAccion": { clase: "lectura", herramienta: "consultar_metrica" },
  "app/(app)/p/[programa]/proxima-cohorte/acciones.ts#asignarProximaCohorteAccion": { clase: "expuesta", accion: "asignar_proxima_cohorte" },

  "app/(app)/p/[programa]/recursos/acciones.ts#crearRecursoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear un recurso del programa." },
  "app/(app)/p/[programa]/recursos/acciones.ts#reemplazarRecursoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Reemplazar un recurso del programa." },
  "app/(app)/p/[programa]/recursos/acciones.ts#desactivarRecursoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar un recurso del programa." },
  "app/(app)/p/[programa]/recursos/acciones.ts#borrarRecursoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Borrar un recurso del programa que no se ha usado." },

  "app/(app)/p/[programa]/programa/acciones-reporte-whatsapp.ts#guardarReporteWhatsappAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el reporte por WhatsApp de un programa." },
  "app/(app)/p/[programa]/programa/acciones-cierre-de-ventas.ts#guardarCierreDeVentasAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el cierre de ventas por WhatsApp de un programa." },
  "app/(app)/p/[programa]/programa/acciones.ts#crearOVincularPlataformaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear o vincular una plataforma de pago." },
  "app/(app)/p/[programa]/programa/acciones.ts#asociarPlataformaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Vincular una plataforma de pago al programa." },
  "app/(app)/p/[programa]/programa/acciones.ts#desasociarPlataformaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desvincular una plataforma de pago del programa." },
  "app/(app)/p/[programa]/programa/acciones.ts#crearEnlacePagoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear un enlace de pago." },
  "app/(app)/p/[programa]/programa/acciones.ts#reemplazarEnlacePagoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Reemplazar un enlace de pago." },
  "app/(app)/p/[programa]/programa/acciones.ts#asignarSkuDeEnlacePagoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Elegir el SKU que vende un enlace de pago." },
  "app/(app)/p/[programa]/programa/acciones.ts#desactivarEnlacePagoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar un enlace de pago." },

  "app/(app)/acciones-vista.ts#cambiarVista": { clase: "fuera", razon: "La suplantación de identidad siempre queda fuera del MCP." },
  "app/(app)/acciones-vista.ts#verComoUsuario": { clase: "fuera", razon: "La suplantación de identidad siempre queda fuera del MCP." },

  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#guardarIntegracionAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar una integración del programa." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#configurarMetaCapiAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el envío de conversiones a Meta." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#mandarPruebaMetaCapiAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Enviar una prueba de la integración con Meta." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#guardarRoundRobinAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar la asignación rotativa de citas." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#probarIntegracionAccion": { clase: "lectura", herramienta: null, razon: "Las pruebas de integraciones todavía solo se consultan en la app." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#sincronizarMetaDelProgramaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Sincronizar manualmente los datos de Meta de un programa." },

  "app/(app)/perfil/acciones.ts#guardarCloserIdPropioAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el identificador comercial del perfil propio." },
  "app/(app)/perfil/acciones.ts#asignarMiCalendlyAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el Calendly del perfil propio." },
  "app/(app)/acciones-calendly.ts#eventosDeMembresiaAccion": { clase: "lectura", herramienta: null, razon: "Los tipos de evento de Calendly todavía solo se consultan en la app." },
  "app/(app)/acciones-calendly.ts#asignarEventoDeMembresiaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Asignar un tipo de evento de Calendly a una membresía." },
  "app/(app)/p/[programa]/programa/acciones-umbrales.ts#guardarUmbralAccion": { clase: "expuesta", accion: "guardar_umbral" },

  "app/(app)/p/[programa]/programa/acciones-meta.ts#vincularCuentaMetaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Vincular una cuenta publicitaria de Meta." },
  "app/(app)/p/[programa]/programa/acciones-meta.ts#activarCuentaMetaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Activar una cuenta publicitaria de Meta." },
  "app/(app)/p/[programa]/programa/acciones-meta.ts#desactivarCuentaMetaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar una cuenta publicitaria de Meta." },
  "app/(app)/p/[programa]/programa/acciones-plan-inversion.ts#guardarTramoDePlanAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear o editar un tramo del plan de inversión diario de una cuenta de Meta." },
  "app/(app)/p/[programa]/programa/acciones-plan-inversion.ts#desactivarTramoDePlanAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar un tramo del plan de inversión diario." },

  "app/(app)/p/[programa]/deals/acciones.ts#moverDeal": { clase: "expuesta", accion: "mover_etapa" },
  "app/(app)/p/[programa]/deals/acciones.ts#revisarMovimientoAccion": { clase: "lectura", herramienta: "preparar_accion" },
  "app/(app)/p/[programa]/deals/acciones.ts#crearDeal": { clase: "expuesta", accion: "crear_deal" },

  "app/(app)/p/[programa]/programa/acciones-objetivos.ts#guardarObjetivoAccion": { clase: "expuesta", accion: "guardar_objetivo" },
  "app/(app)/p/[programa]/programa/acciones-objetivos.ts#quitarObjetivoAccion": { clase: "expuesta", accion: "quitar_objetivo" },
  "app/(app)/p/[programa]/programa/acciones-objetivos.ts#copiarObjetivosAccion": { clase: "expuesta", accion: "copiar_objetivos" },

  "app/(app)/p/[programa]/programa/acciones-programa.ts#crearProgramaInactivoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear un programa inactivo." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#editarProgramaAccion": { clase: "expuesta", accion: "editar_programa" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#desactivarProgramaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar un programa." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#activarProgramaDesdeFichaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Activar un programa después de validar su configuración." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#agregarAlProgramaAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#quitarDelProgramaAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#marcarSetterPorDefectoAccion": { clase: "expuesta", accion: "marcar_setter_por_defecto" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#conectarCalendlyAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#editarCohorteAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Editar las notas de una cohorte." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#crearSkuAccion": { clase: "expuesta", accion: "crear_sku" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#editarSkuAccion": { clase: "expuesta", accion: "editar_sku" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#desactivarSkuAccion": { clase: "expuesta", accion: "desactivar_sku" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#reactivarSkuAccion": { clase: "expuesta", accion: "reactivar_sku" },

  "app/(app)/p/[programa]/deals/[id]/acciones.ts#moverConHechoAccion": { clase: "expuesta", accion: "mover_etapa" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#deshacerEventoAccion": { clase: "expuesta", accion: "deshacer_evento" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#editarDealAccion": { clase: "expuesta", accion: "editar_deal" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anularDealAccion": { clase: "expuesta", accion: "anular_deal" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#asignarSkuAccion": { clase: "expuesta", accion: "asignar_sku" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#cambiarSkuDeLineaAccion": { clase: "expuesta", accion: "cambiar_sku" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#opcionesDeSkuDelDealAccion": { clase: "lectura", herramienta: "ficha_de_deal" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#editarValorLineaAccion": { clase: "expuesta", accion: "editar_valor_linea" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#quitarLineaAccion": { clase: "expuesta", accion: "quitar_linea" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anularLineaAccion": { clase: "expuesta", accion: "anular_linea" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#confirmarCorreoDesdeDealAccion": { clase: "expuesta", accion: "confirmar_contacto" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#separarCorreoDesdeDealAccion": { clase: "expuesta", accion: "separar_contacto" },
      "app/(app)/p/[programa]/deals/[id]/acciones.ts#marcarLinkEnviadoAccion": { clase: "expuesta", accion: "marcar_link_enviado" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#editarAcuerdoAccion": { clase: "expuesta", accion: "editar_acuerdo_de_pago" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anotarAccion": { clase: "expuesta", accion: "anotar" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#proximaCohorteAccion": { clase: "expuesta", accion: "proxima_cohorte" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#registrarActividadAccion": { clase: "expuesta", accion: "registrar_actividad" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#registrarAbonoAccion": { clase: "expuesta", accion: "registrar_abono" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pedirSubidaParaAbonoAccion": { clase: "fuera", razon: "Prepara la subida de un ARCHIVO; el MCP no sube archivos y el enlace del comprobante entra por registrar_abono o pegar_comprobante." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#cambiarPlataformaDeAbonoAccion": { clase: "expuesta", accion: "cambiar_plataforma_de_abono" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#crearPlataformaParaAbonoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear una plataforma de pago al registrar un abono." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pegarComprobanteAccion": { clase: "expuesta", accion: "pegar_comprobante" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pedirSubidaComprobanteAccion": { clase: "fuera", razon: "Prepara la subida de un ARCHIVO; el MCP no sube archivos y el enlace del comprobante entra por pegar_comprobante." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#confirmarComprobanteAccion": { clase: "fuera", razon: "Cierra la subida de un ARCHIVO ya cargado desde el navegador (verifica y adjunta el archivo); el MCP no sube archivos, así que no tiene un archivo que confirmar." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anularAbonoAccion": { clase: "expuesta", accion: "anular_abono" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#marcarOnboardedAccion": { clase: "expuesta", accion: "marcar_onboarded" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#marcarCortesiaAccion": { clase: "expuesta", accion: "marcar_cortesia" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#desmarcarOnboardedAccion": { clase: "expuesta", accion: "desmarcar_onboarded" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#completarAgendadaAccion": { clase: "expuesta", accion: "completar_agendada" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pegarGrainAccion": { clase: "expuesta", accion: "pegar_grain" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#marcarShowAccion": { clase: "expuesta", accion: "marcar_show" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#marcarConfirmacionAccion": { clase: "expuesta", accion: "marcar_confirmacion" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#reagendarLlamadaAccion": { clase: "expuesta", accion: "reagendar_llamada" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#marcarFallidaAccion": { clase: "expuesta", accion: "marcar_fallida" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#corregirResultadoAccion": { clase: "expuesta", accion: "corregir_resultado" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#horasDisponiblesAccion": { clase: "lectura", herramienta: "horas_disponibles" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#agendarLlamadaAccion": { clase: "expuesta", accion: "agendar_llamada" },

  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#crearFuenteAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear una fuente de registros." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#editarFuenteAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Editar una fuente de registros." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#probarFuenteAccion": { clase: "lectura", herramienta: null, razon: "Las pruebas de fuentes todavía solo se consultan en la app." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#activarFuenteAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Activar una fuente de registros." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#rotarSecretoFuenteAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#guardarSecretoFuenteAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#desactivarFuenteAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar una fuente de registros." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#marcarFuentePrincipalAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Elegir la fuente principal de un programa." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#editarPlantillaLeadAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el mapeo de campos de una fuente." },

  "app/(app)/ajustes/catalogos/acciones.ts#agregarAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Agregar un valor a un catálogo." },
  "app/(app)/ajustes/catalogos/acciones.ts#editarBooleanoAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Cambiar una propiedad de un valor de catálogo." },
  "app/(app)/ajustes/catalogos/acciones.ts#renombrarAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Renombrar un valor de catálogo." },
  "app/(app)/ajustes/catalogos/acciones.ts#desactivarAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desactivar un valor de catálogo." },
  "app/(app)/ajustes/catalogos/acciones.ts#reactivarAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Reactivar un valor de catálogo." },
  "app/(app)/ajustes/catalogos/acciones.ts#borrarAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Borrar un valor de catálogo que no se ha usado." },
  "app/(app)/ajustes/catalogos/acciones.ts#crearPlataformaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Crear una plataforma de pago global." },
  "app/(app)/ajustes/catalogos/acciones.ts#asociarProgramaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Vincular una plataforma de pago a un programa." },
  "app/(app)/ajustes/catalogos/acciones.ts#desasociarProgramaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Desvincular una plataforma de pago de un programa." },

  "app/(app)/ajustes/usuarios/acciones.ts#crearUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#editarUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#desactivarUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#reactivarUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#agregarWhatsappDeUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#quitarWhatsappDeUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#revocarConexionDeIa": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#asignarCalendlyDeMembresiaAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el Calendly de una membresía." },
  "app/(app)/ajustes/usuarios/acciones.ts#gestionarCalendlyExtraAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar una dirección adicional de Calendly." },

  "app/(app)/p/[programa]/leads/acciones.ts#buscarLeadsAccion": { clase: "lectura", herramienta: "buscar_leads" },
  "app/(app)/p/[programa]/leads/acciones.ts#confirmarCorreoAccion": { clase: "expuesta", accion: "confirmar_contacto" },
  "app/(app)/p/[programa]/leads/acciones.ts#separarCorreoAccion": { clase: "expuesta", accion: "separar_contacto" },
  "app/(app)/p/[programa]/leads/acciones.ts#fijarCedulaAccion": { clase: "pendiente", grupo: "operacion", capacidad: "Escribir o corregir la cédula de una persona (ticket 517: sin acción MCP por ahora)." },

  "app/(app)/ajustes/salud/acciones.ts#reprocesarSobreAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Reprocesar una entrega fallida de una integración." },
  "app/(app)/ajustes/salud/acciones.ts#cargarMasEntregasAccion": { clase: "lectura", herramienta: null, razon: "El historial técnico de entregas todavía solo se consulta en la app." },
  "app/(app)/mi-dia/acciones.ts#crearPersonaAccion": { clase: "expuesta", accion: "crear_persona" },

  "app/(app)/p/[programa]/inbox/acciones.ts#reclamarDealAccion": { clase: "expuesta", accion: "reclamar_deal" },
  "app/(app)/p/[programa]/inbox/acciones.ts#reclamarTodosPorSettearAccion": { clase: "expuesta", accion: "reclamar_todos_por_settear" },
  "app/(app)/p/[programa]/inbox/acciones.ts#previsualizarReclamoCsvAccion": { clase: "fuera", razon: "Vista previa de un CSV subido en la pantalla: el MCP no recibe archivos." },
  "app/(app)/p/[programa]/inbox/acciones.ts#reclamarDealsDeCsvAccion": { clase: "fuera", razon: "Comodidad de pantalla sobre reclamarDealAccion: cuando el MCP reclame un deal, reclamar varios es repetir esa capacidad." },
  "app/(app)/p/[programa]/inbox/acciones.ts#reasignarDealAccion": { clase: "expuesta", accion: "reasignar_deal" },
  "app/(app)/p/[programa]/inbox/acciones.ts#completarAgendadaAccion": { clase: "expuesta", accion: "completar_agendada" },
  "app/(app)/p/[programa]/inbox/acciones.ts#asignarLlamadaSueltaAccion": { clase: "expuesta", accion: "asignar_llamada_suelta" },
  "app/(app)/p/[programa]/inbox/acciones.ts#descartarLlamadaSueltaAccion": { clase: "expuesta", accion: "descartar_llamada_suelta" },
  "app/(app)/p/[programa]/inbox/acciones.ts#crearDealDesdeSueltaAccion": { clase: "expuesta", accion: "crear_deal_desde_suelta" },
  "app/(app)/p/[programa]/inbox/acciones.ts#buscarDealsAbiertosAccion": { clase: "lectura", herramienta: "tablero_de_deals" },
  "app/(app)/p/[programa]/inbox/acciones.ts#buscarLeadsParaPagoAccion": { clase: "lectura", herramienta: "buscar_leads", razon: "La misma búsqueda de leads, para elegir a quién se asigna una compra de la pasarela." },
  "app/(app)/p/[programa]/inbox/acciones.ts#asignarCompraAccion": { clase: "expuesta", accion: "asignar_compra" },
  "app/(app)/p/[programa]/calls/acciones.ts#detalleDeLlamadaAccion": { clase: "lectura", herramienta: "ficha_de_deal" },
  "app/(app)/p/[programa]/calls/acciones.ts#marcarConfirmacionMasivaAccion": { clase: "fuera", razon: "Comodidad de pantalla: el MCP ya confirma cada cita con marcar_confirmacion." },

  "app/(app)/mi-espacio/acciones.ts#emitirMiTokenAccion": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/mi-espacio/acciones.ts#revocarMiTokenAccion": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/mi-espacio/acciones.ts#desconectarMiConexionAccion": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/mi-espacio/acciones.ts#asignarMiCalendlyAccion": { clase: "pendiente", grupo: "configuracion", capacidad: "Configurar el Calendly del espacio propio." },
  "app/(app)/mi-espacio/acciones.ts#marcarNovedadCalendlyVistaAccion": { clase: "expuesta", accion: "marcar_novedad_vista" },
  "app/(app)/mi-espacio/acciones.ts#abrirNovedadCalendlyAccion": { clase: "expuesta", accion: "marcar_novedad_vista" },
} as const satisfies Record<ClaveDeServerAction, CoberturaDeServerAction>;

/**
 * Acciones del MCP sin server action propia en la app, cada una con su razón. Hallazgo del 13-nov: la app no tiene
 * botón para anular una llamada; solo la anula al deshacer su registro (`lib/deshacer/deshacer.ts`). El MCP sí la expone.
 */
export const ACCIONES_SIN_PAR_EN_LA_APP = {
  anular_llamada: "La app solo anula una llamada al deshacer su registro; no tiene server action propia.",
} as const;

/**
 * Solo baja cuando una capacidad pendiente entra al MCP o sale justificadamente de su alcance.
 * 16-nov (Alejandro): 96 → 97 por una capacidad nueva, no por una regresión: asignar a un lead una compra de la
 * pasarela que no se emparejó sola (451, Hotmart). Entra como pendiente de operación hasta que el MCP la exponga.
 * 17-nov: reasignar_deal expuesta (411, ADR 0134), 97 → 96.
 * 20-nov: 96 → 98 por capacidades nuevas del 459 (ADR 0139): crear, editar, desactivar y reactivar un SKU y editar la
 * ventana de una cohorte entran como pendientes de configuración; sale crearCohorteAccion (la cohorte nace con su SKU).
 * 20-nov: 98 → 102 por las cuatro acciones de líneas del 460 (asignar SKU, editar valor, quitar y anular línea): pendientes de
 * operación hasta que el MCP escriba líneas (hoy ficha_de_deal solo las lee).
 * 21-nov (386): las ocho de SKUs y líneas entran al MCP (crear, editar, desactivar y reactivar SKU; asignar SKU, editar valor, quitar y
 * anular línea), 102 → 94.
 * 7-dic (386, O1): cobro y onboarding entran al MCP (marcar link enviado, acuerdo de pago, pegar comprobante, onboarding, cortesía) y
 * tres de comprobante por archivo salen como `fuera`; el tope baja al conteo real, 90 → 81.
 * 7-dic (386, O3): próxima cohorte (2), editar deal y agendar/reagendar entran al MCP; el tope baja al conteo real, 81 → 76
 * (75 de O3 más `fijarCedulaAccion` del 517, que llegó a main como pendiente).
 * 8-dic (386, configuración, tanda 1): objetivos (guardar, quitar, copiar) y umbral entran al MCP; el tope baja al conteo
 * real, 76 → 60 (el 76 ya estaba 12 por encima de los 64 pendientes de entonces: este paso lo deja exacto).
 * 8-dic (386, configuración, tanda 2): editar el programa (nombre y parámetros, nunca el slug) y el setter por defecto entran al
 * MCP, 60 → 58. La ventana de la cohorte queda pendiente mientras se define si las cohortes salen del CRM.
 * 8-dic (525, fase 4a): la ventana y las metas salen del ciclo (ADR 0151; se editan en el SKU, que ya está en el MCP) y
 * `reactivarProgramaAccion` se borra por no tener pantalla (la ficha activa con `activarProgramaDesdeFichaAccion`); entra
 * elegir el SKU de un enlace de pago. 58 → 57.
 * 8-dic (417): 57 → 59 por dos capacidades NUEVAS, no por una regresión: guardar y desactivar un tramo del plan de
 * inversión diario. Entran como pendientes de configuración; el ticket no abre herramientas nuevas en el MCP.
 */
export const TOPE_DE_PENDIENTES_DEL_MCP = 59;

type RazonSinLista =
  | `Se pide por consultar_hechos: ${string}`
  | `Cifra de resumen_del_hub: ${string}`
  | `Pendiente en el MCP: ${string}`;

/** Conceptos que no abren filas propias, con la ruta de consulta que conserva su definición canónica. */
export const CONCEPTOS_SIN_LISTA_EN_EL_MCP = {
  cupos_vendidos: "Se pide por consultar_hechos: son las ventas del día agrupadas por fecha.",
  llevamos: "Cifra de resumen_del_hub: es el acumulado del periodo, no otro conjunto de filas.",
  recaudado: "Cifra de resumen_del_hub: acompaña a las ventas elegidas y no tiene filas distintas.",
  por_cobrar: "Cifra de resumen_del_hub: es vendido menos recaudado para las mismas ventas.",
  comision: "Cifra de resumen_del_hub: es un porcentaje sobre lo vendido, no una población aparte.",
  citas_del_dia: "Se pide por consultar_hechos: son las citas agrupadas por el día de la cita.",
  show_sin_confirmar: "Cifra de resumen_del_hub: es una tasa del grupo de citas y comparte sus filas.",
  cita_a_venta: "Cifra de resumen_del_hub: es una tasa del grupo de citas y comparte sus filas.",
  meta: "Cifra de resumen_del_hub: es el objetivo declarado de la cohorte, no filas operativas.",
  objetivo_cohorte: "Cifra de resumen_del_hub: es el objetivo declarado de la cohorte, no filas operativas.",
  objetivo_de_leads: "Cifra de resumen_del_hub: es un objetivo declarado por día, no filas operativas.",
  dias_del_ritmo: "Cifra de resumen_del_hub: es el parámetro de la ventana del ritmo.",
  citas_minimas: "Cifra de resumen_del_hub: es el mínimo configurado para confiar en una tasa.",
  objetivo_mes: "Cifra de resumen_del_hub: reparte el objetivo de las cohortes sobre el mes.",
  objetivo_semana: "Cifra de resumen_del_hub: reparte el objetivo mensual sobre la semana.",
  esperado_a_hoy: "Cifra de resumen_del_hub: es el objetivo proporcional a los días transcurridos.",
  faltan: "Cifra de resumen_del_hub: es objetivo menos ventas de la cohorte.",
  por_dia_habil: "Cifra de resumen_del_hub: reparte lo que falta entre los días hábiles restantes.",
  objetivo_del_dia: "Cifra de resumen_del_hub: reparte el objetivo mensual sobre el día.",
  proyeccion: "Cifra de resumen_del_hub: proyecta el cierre a partir del ritmo medido.",
  leads_que_hacen_falta: "Cifra de resumen_del_hub: deriva la necesidad diaria de las tasas y el objetivo.",
  cupos_con_caja: "Se pide por consultar_hechos: son ventas relacionadas con sus abonos vigentes.",
  escalera_sin_resultado: "Se pide por consultar_hechos: es una marca de los deals de la escalera.",
  descuento_promedio: "Cifra de resumen_del_hub: promedia el descuento de las ventas, sin filas propias.",
  descuento_promedio_porcentaje: "Cifra de resumen_del_hub: expresa el mismo descuento como porcentaje.",
  dias_cita_a_pago: "Cifra de resumen_del_hub: devuelve las medianas de pago rápido y pago después de la escalera de Comercial.",
  perdidos_por_motivo: "Cifra de resumen_del_hub: agrupa los deals perdidos por su motivo vigente.",
  ticket_perdido: "Cifra de resumen_del_hub: suma en USD el ticket perdido por cada motivo y declara los deals sin ticket.",
  presupuesto: "Cifra de resumen_del_hub: es la parte consumida del presupuesto de la cohorte.",
  agendas_dia: "Cifra de resumen_del_hub: promedia las agendas sobre los días hábiles transcurridos.",
  agendas_req: "Cifra de resumen_del_hub: deriva las agendas necesarias del objetivo y las tasas.",
  inversion_req: "Cifra de resumen_del_hub: deriva la inversión diaria de agendas y costo por agenda.",
  roas_proy: "Cifra de resumen_del_hub: proyecta el ROAS cuando terminen las citas pendientes.",
  envios_sin_id: "Se pide por consultar_hechos: son envíos de pauta sin anuncio identificado.",
  registros_sin_utm: "Se pide por consultar_hechos: son envíos agrupables por la categoría sin origen.",
  ventas_sin_anuncio: "Se pide por consultar_hechos: son ventas atribuibles a envíos sin anuncio identificado.",
  embudo: "Se pide por consultar_hechos: cuenta envíos por el paso alcanzado en el formulario.",
  inversion: "Se pide por consultar_hechos: es gasto de pauta agrupado por periodo.",
  inversion_planeada: "Cifra de resumen_del_hub: suma el plan diario que Pauta cargó por cuenta, sin personas que listar.",
  diferencia_plan: "Cifra de resumen_del_hub: resta la inversión planeada a la inversión real del mismo periodo.",
  costo_agenda_crm: "Cifra de resumen_del_hub: divide inversión entre agendas del CRM.",
  cac: "Cifra de resumen_del_hub: divide inversión entre ventas del mismo periodo.",
  costo_agenda_meta: "Cifra de resumen_del_hub: divide inversión entre agendas informadas por Meta.",
  agendas_meta: "Cifra de resumen_del_hub: agendas que reporta el pixel de Meta, el denominador del costo según Meta.",
  roas: "Cifra de resumen_del_hub: relaciona vendido atribuido con inversión convertida.",
  profit: "Cifra de resumen_del_hub: resta la inversión al vendido atribuido.",
  vendido_cohorte: "Cifra de resumen_del_hub: el numerador del ROAS, vendido de la cohorte de registro del periodo.",
  cpm: "Cifra de resumen_del_hub: agrega costo e impresiones reportados por Meta.",
  ctr: "Cifra de resumen_del_hub: agrega clics e impresiones reportados por Meta.",
  llegada_landing: "Cifra de resumen_del_hub: agrega llegadas y clics reportados por Meta.",
  conversion_landing: "Cifra de resumen_del_hub: relaciona envíos con llegadas a la página.",
  frecuencia: "Cifra de resumen_del_hub: agrega impresiones y alcance reportados por Meta.",
} as const satisfies Partial<Record<ClaveDeConcepto, RazonSinLista>>;

/**
 * Solo baja cuando un concepto obtiene una lista consultable propia.
 * 17-nov (411): 49 → 52 porque `dias_cita_a_pago`, `perdidos_por_motivo` y `ticket_perdido` pasaron de «Pendiente en el MCP»
 * a «Cifra de resumen_del_hub» (sin filas propias). El total de excepciones no creció (49 + 3 = 52); los pendientes bajaron de 3 a 0.
 * 18-nov (auditoría D-2): 52 → 54 por dos conceptos NUEVOS, `vendido_cohorte` y `ventas_cohorte`, el numerador del ROAS que la
 * tabla de Pauta muestra para que ROAS = vendido de la cohorte ÷ inversión se pueda comprobar. Salen en el bloque `pauta`.
 * 26-nov (Mi espacio 2b): 54 → 55 por `show_sin_confirmar`, concepto NUEVO que sale como cifra de resumen_del_hub.
 * 3-dic (503b): 55 → 52 al retirar las tres claves de «Cómo nació la venta», reemplazadas por el tipo de cierre.
 * 8-dic (386): 52 → 51 porque `ventas_cohorte` abre su lista (`pauta_meta`, nivel total, paso venta).
 * 8-dic (417): 51 → 53 por dos conceptos NUEVOS de la tabla de Pauta, `inversion_planeada` y `diferencia_plan` (dinero
 * que Pauta planea, sin personas): salen en el bloque `pauta` de resumen_del_hub, la misma lectura que la pantalla.
 */
export const TOPE_DE_CONCEPTOS_SIN_LISTA_DEL_MCP = 53;

/** Solo baja cuando un concepto pendiente entra al MCP. */
export const TOPE_DE_CONCEPTOS_PENDIENTES_DEL_MCP = 0;

/** Ruta estable de cada concepto que resumen_del_hub ya devuelve en su salida estructurada. */
export const CIFRAS_EN_EL_RESUMEN = {
  llevamos: "norte.cohorte.vendidos",
  recaudado: "cifras.recaudado",
  por_cobrar: "cifras.por_cobrar",
  comision: "cifras_derivadas.comision.total_usd",
  cita_a_venta: "tasas.cita_a_venta",
  show_sin_confirmar: "tasas.show_sin_confirmar",
  meta: "norte.cohorte.meta",
  objetivo_cohorte: "norte.cohorte.meta",
  objetivo_de_leads: "cifras_derivadas.leads.objetivo_por_dia",
  dias_del_ritmo: "proyeccion.dias_del_ritmo",
  citas_minimas: "proyeccion.citas_minimas",
  objetivo_mes: "norte.metas_del_mes.meta_cupos",
  objetivo_semana: "norte.metas_del_mes.objetivo_semana",
  esperado_a_hoy: "norte.cohorte.ventana.esperado",
  faltan: "norte.cohorte.faltan",
  por_dia_habil: "norte.metas_del_mes.por_dia_habil",
  objetivo_del_dia: "norte.cohorte.ventana.meta_dinamica",
  proyeccion: "proyeccion.ventas",
  leads_que_hacen_falta: "proyeccion.leads_que_hacen_falta",
  descuento_promedio: "cifras_derivadas.descuento.promedio_usd",
  descuento_promedio_porcentaje: "cifras_derivadas.descuento.promedio_porcentaje",
  dias_cita_a_pago: "dias_cita_a_pago",
  perdidos_por_motivo: "perdidos",
  ticket_perdido: "perdidos",
  presupuesto: "proyeccion.presupuesto",
  agendas_dia: "proyeccion.agendas_dia",
  agendas_req: "proyeccion.agendas_req",
  inversion_req: "proyeccion.inversion_req",
  roas_proy: "proyeccion.roas_proy",
  inversion_planeada: "pauta",
  diferencia_plan: "pauta",
  costo_agenda_crm: "pauta",
  cac: "pauta",
  costo_agenda_meta: "pauta",
  agendas_meta: "pauta",
  roas: "pauta",
  profit: "pauta",
  vendido_cohorte: "pauta",
  cpm: "pauta",
  ctr: "pauta",
  llegada_landing: "pauta",
  conversion_landing: "pauta",
  frecuencia: "pauta",
} as const satisfies Partial<Record<ClaveDeConcepto, string>>;

export function viaDeConceptoSinLista(clave: ClaveRegistrada): "consultar_hechos" | "resumen_del_hub" | "pendiente" {
  const razon = (CONCEPTOS_SIN_LISTA_EN_EL_MCP as Partial<Record<ClaveRegistrada, RazonSinLista>>)[clave];
  if (!razon) throw new Error(`El concepto ${clave} no tiene vía de consulta registrada.`);
  if (razon.startsWith("Pendiente en el MCP")) return "pendiente";
  return razon.startsWith("Se pide por consultar_hechos")
    ? "consultar_hechos"
    : "resumen_del_hub";
}

type FichaAuditable = { listas: readonly string[] };

/** Compara fichas, listas y excepciones sin depender del registro real; los tests sintéticos muerden ambos bordes. */
export function auditarCoberturaDeConceptos(
  registro: Readonly<Record<string, FichaAuditable>>,
  listasAceptadas: readonly string[],
  excepciones: Readonly<Partial<Record<ClaveDeConcepto | string, string>>>,
) {
  const claves = Object.keys(registro);
  const clavesDeExcepcion = Object.keys(excepciones);
  const aceptadas = new Set(listasAceptadas);
  return {
    sinCobertura: claves.filter((clave) => registro[clave].listas.length === 0 && !(clave in excepciones)).sort(),
    listasDesconocidas: claves.flatMap((clave) => registro[clave].listas
      .filter((lista) => !aceptadas.has(lista))
      .map((lista) => `${clave}:${lista}`)).sort(),
    excepcionesInexistentes: clavesDeExcepcion.filter((clave) => !(clave in registro)).sort(),
    excepcionesConLista: clavesDeExcepcion.filter((clave) => (registro[clave]?.listas.length ?? 0) > 0).sort(),
  };
}
