import type { Rol } from "@/lib/auth/roles";
import { ETAPAS_EN_ORDEN } from "@/lib/deals/etapas";
import { ESCALONES } from "@/lib/escalones";
import type { ACCIONES } from "@/lib/mcp/acciones";
import { explicacionDe } from "@/lib/metricas/explicacion";
import { fichaDe, type ClaveRegistrada } from "@/lib/metricas/registro";
import { BUCKETS_DE_ANTIGUEDAD } from "@/lib/queries/embudo-con-filas";
import { PASOS_DE_CONVERSION } from "@/lib/queries/embudo-etapas";
import type { ClavePautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import { METRICAS_DE_LISTA } from "@/lib/queries/filtros-de-lista";
import { capacidadParaMetrica, type Metrica } from "@/lib/queries/metricas-con-filas";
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
const COBERTURA_DECLARADA = {
  "app/oauth/autorizar/acciones.ts#permitirConexion": { clase: "fuera", razon: "El consentimiento OAuth siempre queda fuera del MCP." },
  "app/oauth/autorizar/acciones.ts#cancelarConexion": { clase: "fuera", razon: "El consentimiento OAuth siempre queda fuera del MCP." },

  "app/(app)/media/acciones.ts#masDelTableroAccion": { clase: "lectura", herramienta: "contenido_de_media" },
  "app/(app)/media/acciones.ts#crearCreadorAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#editarCreadorAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#activarCreadorAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/acciones.ts#crearPiezaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#crearLinkFijoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#editarPiezaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#marcarPublicadaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#quitarPublicadaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/acciones.ts#salioAyerAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/acciones.ts#guardarGuionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/acciones.ts#anularPiezaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker)." },
  "app/(app)/media/guiones/acciones.ts#crearColeccionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#editarColeccionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#archivarColeccionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#agregarVideosAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#quitarVideosAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#transcribirColeccionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#pasarAGuionesAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#corregirGuionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/acciones.ts#quitarGuionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/transcribir/acciones.ts#revisarLinksAccion": { clase: "lectura", herramienta: null, razon: "Es el paso previo a transcribir links, que no se hace por MCP." },
  "app/(app)/media/guiones/transcribir/acciones.ts#transcribirLinksAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/transcribir/acciones.ts#renombrarTandaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/transcribir/acciones.ts#reintentarVideoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/transcribir/acciones.ts#reintentarTandaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/guiones/transcribir/acciones.ts#abandonarVideoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#moverAEspacioAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#pasarAlProximoEspacioAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#guardarNormaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#retomarNormaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#quitarNormaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#cambiarUnDiaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#cambiarCadaSemanaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#quitarCambioDeUnDiaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#guardarReglasAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#asignarEncargadoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#crearTipoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#editarTipoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#activarTipoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/parrilla/acciones.ts#borrarTipoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/edicion/acciones.ts#masVideosDeEdicionAccion": { clase: "lectura", herramienta: "contenido_de_media" },
  "app/(app)/media/edicion/acciones.ts#enviarAEditorAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/edicion/acciones.ts#intercambiarEnColaAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/edicion/acciones.ts#entregarAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/edicion/acciones.ts#aprobarAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/edicion/acciones.ts#pedirCorreccionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/edicion/acciones.ts#guardarCapacidadAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#agendarGrabacionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#guionesParaAgendarAccion": { clase: "lectura", herramienta: null, razon: "Es el paso previo a agendar una grabación, que no se hace por MCP." },
  "app/(app)/media/grabaciones/acciones.ts#textoDeGuionAccion": { clase: "lectura", herramienta: null, razon: "Es el resto de un guion ya abierto en la pantalla; el MCP no lista guiones." },
  "app/(app)/media/grabaciones/acciones.ts#masGrabacionesConfirmadasAccion": { clase: "lectura", herramienta: null, razon: "Es la página que sigue de una columna del tablero; el MCP no lista grabaciones." },
  "app/(app)/media/grabaciones/acciones.ts#cambiarGrabacionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#anularGrabacionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#agregarGuionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones-cruce.ts#buscarEnElAudioAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones-cruce.ts#loQueSeOyoAccion": { clase: "lectura", herramienta: null, razon: "Es lo que se habló en una grabación: solo se lee en la pantalla, al confirmar una toma." },
  "app/(app)/media/grabaciones/acciones-documento.ts#guionesParaCompararAccion": { clase: "lectura", herramienta: null, razon: "Es el paso previo a guardar el documento de guiones, que no se hace por MCP." },
  "app/(app)/media/grabaciones/acciones-documento.ts#guardarDocumentoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#llevarGuionesAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#confirmarGrabacionAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#pegarCrudoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#corregirCrudoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },
  "app/(app)/media/grabaciones/acciones.ts#quitarCrudoAccion": { clase: "fuera", razon: "Media no escribe por MCP (decisión del 7-dic)." },

  "app/(app)/p/[programa]/hub/acciones-graficas.ts#detalleDePuntoAccion": { clase: "lectura", herramienta: "consultar_metrica" },
  "app/(app)/p/[programa]/hub/acciones-tabla-semanal.ts#evidenciaDeCeldaSemanalAccion": { clase: "lectura", herramienta: "consultar_metrica" },

  "app/(app)/p/[programa]/recursos/acciones.ts#crearRecursoAccion": { clase: "expuesta", accion: "crear_recurso" },
  "app/(app)/p/[programa]/recursos/acciones.ts#reemplazarRecursoAccion": { clase: "expuesta", accion: "reemplazar_recurso" },
  "app/(app)/p/[programa]/recursos/acciones.ts#desactivarRecursoAccion": { clase: "expuesta", accion: "desactivar_recurso" },
  "app/(app)/p/[programa]/recursos/acciones.ts#borrarRecursoAccion": { clase: "expuesta", accion: "borrar_recurso" },

  "app/(app)/p/[programa]/programa/acciones-reporte-whatsapp.ts#guardarReporteWhatsappAccion": { clase: "expuesta", accion: "guardar_reporte" },
  "app/(app)/p/[programa]/programa/acciones-cierre-de-ventas.ts#guardarCierreDeVentasAccion": { clase: "expuesta", accion: "guardar_cierre_de_ventas" },
  "app/(app)/p/[programa]/programa/acciones.ts#crearOVincularPlataformaAccion": { clase: "expuesta", accion: "crear_plataforma" },
  "app/(app)/p/[programa]/programa/acciones.ts#asociarPlataformaAccion": { clase: "expuesta", accion: "vincular_plataforma" },
  "app/(app)/p/[programa]/programa/acciones.ts#desasociarPlataformaAccion": { clase: "expuesta", accion: "desvincular_plataforma" },
  "app/(app)/p/[programa]/programa/acciones.ts#crearEnlacePagoAccion": { clase: "expuesta", accion: "crear_enlace_de_pago" },
  "app/(app)/p/[programa]/programa/acciones.ts#reemplazarEnlacePagoAccion": { clase: "expuesta", accion: "reemplazar_enlace_de_pago" },
  "app/(app)/p/[programa]/programa/acciones.ts#asignarSkuDeEnlacePagoAccion": { clase: "expuesta", accion: "asignar_sku_de_enlace_de_pago" },
  "app/(app)/p/[programa]/programa/acciones.ts#desactivarEnlacePagoAccion": { clase: "expuesta", accion: "desactivar_enlace_de_pago" },

  "app/(app)/acciones-vista.ts#cambiarVista": { clase: "fuera", razon: "La suplantación de identidad siempre queda fuera del MCP." },
  "app/(app)/acciones-vista.ts#verComoUsuario": { clase: "fuera", razon: "La suplantación de identidad siempre queda fuera del MCP." },

  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#guardarIntegracionAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#configurarMetaCapiAccion": { clase: "fuera", razon: "Enciende el envío a Meta de datos de personas y exige antes la prueba de la app: va con sus credenciales, en la app." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#mandarPruebaMetaCapiAccion": { clase: "fuera", razon: "Meta no descarta los eventos de prueba: los usa para medir y segmentar. El código se saca de Meta y allá se revisa: se manda desde la app." },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#guardarRoundRobinAccion": { clase: "expuesta", accion: "configurar_reparto_de_turnos" },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#probarIntegracionAccion": { clase: "lectura", herramienta: "estado_de_integraciones" },
  "app/(app)/p/[programa]/programa/acciones-integraciones.ts#sincronizarMetaDelProgramaAccion": { clase: "expuesta", accion: "sincronizar_meta" },

  "app/(app)/acciones-calendly.ts#eventosDeMembresiaAccion": { clase: "lectura", herramienta: "estado_de_integraciones" },
  "app/(app)/acciones-calendly.ts#asignarEventoDeMembresiaAccion": { clase: "expuesta", accion: "asignar_evento_de_calendly" },
  "app/(app)/p/[programa]/programa/acciones-comision.ts#fijarReglaDeComisionAccion": { clase: "expuesta", accion: "fijar_comision_de_closer" },
  "app/(app)/p/[programa]/programa/acciones-umbrales.ts#guardarUmbralAccion": { clase: "expuesta", accion: "guardar_umbral" },

  "app/(app)/p/[programa]/programa/acciones-pushes.ts#guardarPushAccion": { clase: "fuera", razon: "Los pushes se arman en la app, con su vista previa; escribirlos por el MCP queda para el ticket 547." },
  "app/(app)/p/[programa]/programa/acciones-pushes.ts#enviarMensajeARevisionAccion": { clase: "fuera", razon: "Los pushes se arman en la app, con su vista previa; escribirlos por el MCP queda para el ticket 547." },
  "app/(app)/p/[programa]/programa/acciones-pushes.ts#prenderPushAccion": { clase: "fuera", razon: "Los pushes se arman en la app, con su vista previa; escribirlos por el MCP queda para el ticket 547." },
  "app/(app)/p/[programa]/programa/acciones-pushes.ts#borrarPushAccion": { clase: "fuera", razon: "Los pushes se arman en la app, con su vista previa; escribirlos por el MCP queda para el ticket 547." },
  "app/(app)/p/[programa]/programa/acciones-pushes.ts#pedirSubidaDePushAccion": { clase: "fuera", razon: "Sube un archivo desde el navegador: se hace en la app." },
  "app/(app)/p/[programa]/programa/acciones-pushes.ts#confirmarArchivoDePushAccion": { clase: "fuera", razon: "Sube un archivo desde el navegador: se hace en la app." },
  "app/(app)/p/[programa]/programa/acciones-pushes.ts#actualizarAprobacionesAccion": { clase: "lectura", herramienta: "consultar_datos", razon: "Por el MCP se lee lo último que contestó Meta; volver a preguntarle se hace en la app." },

  "app/(app)/p/[programa]/programa/acciones-meta.ts#vincularCuentaMetaAccion": { clase: "expuesta", accion: "vincular_cuenta_meta" },
  "app/(app)/p/[programa]/programa/acciones-meta.ts#activarCuentaMetaAccion": { clase: "expuesta", accion: "activar_cuenta_meta" },
  "app/(app)/p/[programa]/programa/acciones-meta.ts#desactivarCuentaMetaAccion": { clase: "expuesta", accion: "desactivar_cuenta_meta" },
  "app/(app)/p/[programa]/programa/acciones-plan-inversion.ts#guardarTramoDePlanAccion": { clase: "expuesta", accion: "guardar_tramo_de_plan" },
  "app/(app)/p/[programa]/programa/acciones-plan-inversion.ts#desactivarTramoDePlanAccion": { clase: "expuesta", accion: "desactivar_tramo_de_plan" },

  "app/(app)/p/[programa]/deals/acciones.ts#revisarMovimientoAccion": { clase: "lectura", herramienta: "preparar_accion" },
  "app/(app)/p/[programa]/deals/acciones.ts#crearDeal": { clase: "expuesta", accion: "crear_deal" },
  "app/(app)/p/[programa]/deals/acciones.ts#masTarjetasDeColumnaAccion": { clase: "lectura", herramienta: "tablero_de_deals" },

  "app/(app)/p/[programa]/programa/acciones-objetivos.ts#guardarObjetivoAccion": { clase: "expuesta", accion: "guardar_objetivo" },
  "app/(app)/p/[programa]/programa/acciones-objetivos.ts#quitarObjetivoAccion": { clase: "expuesta", accion: "quitar_objetivo" },
  "app/(app)/p/[programa]/programa/acciones-objetivos.ts#copiarObjetivosAccion": { clase: "expuesta", accion: "copiar_objetivos" },

  "app/(app)/p/[programa]/programa/acciones-programa.ts#crearProgramaInactivoAccion": { clase: "expuesta", accion: "crear_programa" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#editarProgramaAccion": { clase: "expuesta", accion: "editar_programa" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#desactivarProgramaAccion": { clase: "expuesta", accion: "desactivar_programa" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#activarProgramaDesdeFichaAccion": { clase: "expuesta", accion: "activar_programa" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#agregarAlProgramaAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#quitarDelProgramaAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#marcarSetterPorDefectoAccion": { clase: "expuesta", accion: "marcar_setter_por_defecto" },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#conectarCalendlyAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-programa.ts#editarCohorteAccion": { clase: "expuesta", accion: "editar_notas_de_cohorte" },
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
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#trmDeLaFechaAccion": { clase: "lectura", herramienta: null, razon: "Solo sugiere los USD de un abono en pesos en el formulario; por MCP el closer manda el USD que cuenta." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#editarValorLineaAccion": { clase: "expuesta", accion: "editar_valor_linea" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#quitarLineaAccion": { clase: "expuesta", accion: "quitar_linea" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anularLineaAccion": { clase: "expuesta", accion: "anular_linea" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#confirmarCorreoDesdeDealAccion": { clase: "expuesta", accion: "confirmar_contacto" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#separarCorreoDesdeDealAccion": { clase: "expuesta", accion: "separar_contacto" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#editarAcuerdoAccion": { clase: "expuesta", accion: "editar_acuerdo_de_pago" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anotarAccion": { clase: "expuesta", accion: "anotar" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#registrarActividadAccion": { clase: "expuesta", accion: "registrar_actividad" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#registrarAbonoAccion": { clase: "expuesta", accion: "registrar_abono" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pedirSubidaParaAbonoAccion": { clase: "fuera", razon: "Prepara la subida de un ARCHIVO; el MCP no sube archivos y el enlace del comprobante entra por registrar_abono o pegar_comprobante." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#cambiarPlataformaDeAbonoAccion": { clase: "expuesta", accion: "cambiar_plataforma_de_abono" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#crearPlataformaParaAbonoAccion": { clase: "expuesta", accion: "crear_plataforma" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pegarComprobanteAccion": { clase: "expuesta", accion: "pegar_comprobante" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#pedirSubidaComprobanteAccion": { clase: "fuera", razon: "Prepara la subida de un ARCHIVO; el MCP no sube archivos y el enlace del comprobante entra por pegar_comprobante." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#confirmarComprobanteAccion": { clase: "fuera", razon: "Cierra la subida de un ARCHIVO ya cargado desde el navegador (verifica y adjunta el archivo); el MCP no sube archivos, así que no tiene un archivo que confirmar." },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anularAbonoAccion": { clase: "expuesta", accion: "anular_abono" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#registrarDevolucionAccion": { clase: "expuesta", accion: "registrar_devolucion" },
  "app/(app)/p/[programa]/deals/[id]/acciones.ts#anularDevolucionAccion": { clase: "expuesta", accion: "anular_devolucion" },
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

  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#crearFuenteAccion": { clase: "expuesta", accion: "crear_fuente" },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#editarFuenteAccion": { clase: "expuesta", accion: "editar_fuente" },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#probarFuenteAccion": { clase: "lectura", herramienta: "estado_de_integraciones" },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#activarFuenteAccion": { clase: "expuesta", accion: "activar_fuente" },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#rotarSecretoFuenteAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#guardarSecretoFuenteAccion": { clase: "fuera", razon: "Los tokens y secretos de integraciones siempre quedan fuera del MCP." },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#desactivarFuenteAccion": { clase: "expuesta", accion: "desactivar_fuente" },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#marcarFuentePrincipalAccion": { clase: "expuesta", accion: "marcar_fuente_principal" },
  "app/(app)/p/[programa]/programa/acciones-fuentes.ts#editarPlantillaLeadAccion": { clase: "expuesta", accion: "editar_plantilla_del_lead" },

  "app/(app)/ajustes/catalogos/acciones.ts#agregarAccion": { clase: "expuesta", accion: "agregar_valor_de_catalogo" },
  "app/(app)/ajustes/catalogos/acciones.ts#editarBooleanoAccion": { clase: "expuesta", accion: "cambiar_propiedad_de_valor_de_catalogo" },
  "app/(app)/ajustes/catalogos/acciones.ts#renombrarAccion": { clase: "expuesta", accion: "renombrar_valor_de_catalogo" },
  "app/(app)/ajustes/catalogos/acciones.ts#desactivarAccion": { clase: "expuesta", accion: "desactivar_valor_de_catalogo" },
  "app/(app)/ajustes/catalogos/acciones.ts#reactivarAccion": { clase: "expuesta", accion: "reactivar_valor_de_catalogo" },
  "app/(app)/ajustes/catalogos/acciones.ts#borrarAccion": { clase: "expuesta", accion: "borrar_valor_de_catalogo" },
  "app/(app)/ajustes/catalogos/acciones.ts#crearPlataformaAccion": { clase: "expuesta", accion: "crear_plataforma" },
  "app/(app)/ajustes/catalogos/acciones.ts#asociarProgramaAccion": { clase: "expuesta", accion: "vincular_plataforma" },
  "app/(app)/ajustes/catalogos/acciones.ts#desasociarProgramaAccion": { clase: "expuesta", accion: "desvincular_plataforma" },

  "app/(app)/ajustes/usuarios/acciones.ts#crearUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#editarUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#desactivarUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#reactivarUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#agregarWhatsappDeUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#quitarWhatsappDeUsuarioAccion": { clase: "fuera", razon: "Los usuarios, roles y alcances siempre quedan fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#revocarConexionDeIa": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/ajustes/usuarios/acciones.ts#asignarCalendlyDeMembresiaAccion": { clase: "expuesta", accion: "asignar_cuenta_de_calendly" },
  "app/(app)/ajustes/usuarios/acciones.ts#gestionarCalendlyExtraAccion": { clase: "expuesta", accion: "cambiar_cuenta_adicional_de_calendly" },

  "app/(app)/p/[programa]/leads/acciones.ts#buscarLeadsAccion": { clase: "lectura", herramienta: "buscar_leads" },
  "app/(app)/p/[programa]/leads/acciones.ts#confirmarCorreoAccion": { clase: "expuesta", accion: "confirmar_contacto" },
  "app/(app)/p/[programa]/leads/acciones.ts#separarCorreoAccion": { clase: "expuesta", accion: "separar_contacto" },
  "app/(app)/p/[programa]/leads/acciones.ts#corregirPersonaAccion": { clase: "expuesta", accion: "corregir_persona" },
  "app/(app)/p/[programa]/leads/acciones.ts#deshacerCorreccionDePersonaAccion": { clase: "expuesta", accion: "deshacer_correccion_de_persona" },
  "app/(app)/p/[programa]/leads/acciones.ts#fijarCedulaAccion": { clase: "fuera", razon: "La cédula sola no tiene acción (ticket 517): desde el MCP la escriben corregir_persona y registrar_abono." },
  "app/(app)/p/[programa]/leads/acciones.ts#pedirSubidaDeAnexoAccion": { clase: "fuera", razon: "Prepara la subida de un ARCHIVO de la persona; el MCP no sube archivos (ticket 569)." },
  "app/(app)/p/[programa]/leads/acciones.ts#agregarArchivoAccion": { clase: "fuera", razon: "Agrega un archivo que solo se sube desde la app; el MCP no sube archivos y solo los lee en la ficha de la persona (ticket 569)." },
  "app/(app)/p/[programa]/leads/acciones.ts#agregarNotaAccion": { clase: "fuera", razon: "Las notas y archivos de la persona se agregan y se quitan en la app; el asistente solo los lee en la ficha de la persona (ticket 569)." },
  "app/(app)/p/[programa]/leads/acciones.ts#quitarAnexoAccion": { clase: "fuera", razon: "Las notas y archivos de la persona se agregan y se quitan en la app; el asistente solo los lee en la ficha de la persona (ticket 569)." },

  "app/(app)/ajustes/salud/acciones.ts#reprocesarSobreAccion": { clase: "expuesta", accion: "reprocesar_envio" },
  "app/(app)/ajustes/salud/acciones.ts#cargarMasEntregasAccion": { clase: "lectura", herramienta: "consultar_datos" },

  "app/(app)/p/[programa]/inbox/acciones.ts#reclamarDealAccion": { clase: "expuesta", accion: "reclamar_deal" },
  "app/(app)/p/[programa]/inbox/acciones.ts#reclamarTodosPorSettearAccion": { clase: "expuesta", accion: "reclamar_todos_por_settear" },
  // El reclamo por CSV y la confirmación masiva son el lote de su acción en preparar_accion.
  "app/(app)/p/[programa]/inbox/acciones.ts#previsualizarReclamoCsvAccion": { clase: "expuesta", accion: "reclamar_deal" },
  "app/(app)/p/[programa]/inbox/acciones.ts#reclamarDealsDeCsvAccion": { clase: "expuesta", accion: "reclamar_deal" },
  "app/(app)/p/[programa]/inbox/acciones.ts#reasignarDealAccion": { clase: "expuesta", accion: "reasignar_deal" },
  "app/(app)/p/[programa]/inbox/acciones.ts#completarAgendadaAccion": { clase: "expuesta", accion: "completar_agendada" },
  "app/(app)/p/[programa]/inbox/acciones.ts#asignarLlamadaSueltaAccion": { clase: "expuesta", accion: "asignar_llamada_suelta" },
  "app/(app)/p/[programa]/inbox/acciones.ts#descartarLlamadaSueltaAccion": { clase: "expuesta", accion: "descartar_llamada_suelta" },
  "app/(app)/p/[programa]/inbox/acciones.ts#crearDealDesdeSueltaAccion": { clase: "expuesta", accion: "crear_deal_desde_suelta" },
  "app/(app)/p/[programa]/inbox/acciones.ts#buscarDealsAbiertosAccion": { clase: "lectura", herramienta: "tablero_de_deals" },
  "app/(app)/p/[programa]/inbox/acciones.ts#buscarLeadsParaPagoAccion": { clase: "lectura", herramienta: "buscar_leads", razon: "La misma búsqueda de leads, para elegir a quién se asigna una compra de la pasarela." },
  "app/(app)/p/[programa]/inbox/acciones.ts#asignarCompraAccion": { clase: "expuesta", accion: "asignar_compra" },
  "app/(app)/p/[programa]/calls/acciones.ts#detalleDeLlamadaAccion": { clase: "lectura", herramienta: "ficha_de_deal" },
  "app/(app)/p/[programa]/calls/acciones.ts#marcarConfirmacionMasivaAccion": { clase: "expuesta", accion: "marcar_confirmacion" },

  "app/(app)/mi-espacio/acciones.ts#emitirMiTokenAccion": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/mi-espacio/acciones.ts#revocarMiTokenAccion": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/mi-espacio/acciones.ts#desconectarMiConexionAccion": { clase: "fuera", razon: "Emitir o revocar credenciales siempre queda fuera del MCP." },
  "app/(app)/mi-espacio/acciones.ts#asignarMiCalendlyAccion": { clase: "expuesta", accion: "asignar_cuenta_de_calendly" },
} as const satisfies Record<ClaveDeServerAction, CoberturaDeServerAction>;

/**
 * El registro con el tipo ancho de la unión: hoy ninguna fila es `pendiente` (ticket 532, tope 0) y el literal de arriba ya
 * no tiene esa rama, pero la clase sigue existiendo para la próxima capacidad nueva de la app y el compilador no debe
 * rechazar a quien pregunte por ella (`capacidades`, el guardián).
 */
export const COBERTURA_MCP: Readonly<Record<string, CoberturaDeServerAction>> = COBERTURA_DECLARADA;

/**
 * Acciones del MCP sin server action propia en la app, cada una con su razón. Hallazgo del 13-nov: la app no tiene
 * botón para anular una llamada; solo la anula al deshacer su registro (`lib/deshacer/deshacer.ts`). El MCP sí la expone.
 */
export const ACCIONES_SIN_PAR_EN_LA_APP = {
  anular_llamada: "La app solo anula una llamada al deshacer su registro; no tiene server action propia.",
  // 535: las server actions de estas dos no tenían pantalla que las llamara y se borraron; el MCP usa su función de lib/.
  crear_persona: "La app crea la persona al crear el deal a mano; la acción suelta no tenía pantalla (535).",
  marcar_link_enviado: "La app no tiene botón para marcar el link enviado; la acción no tenía pantalla (535).",
  marcar_novedad_vista: "La app marca vistas las novedades de Calendly al abrir el deal, sin acción propia (537).",
} as const;

/** Solo baja cuando una capacidad pendiente entra al MCP o sale justificadamente de su alcance. */
export const TOPE_DE_PENDIENTES_DEL_MCP = 0;

type RazonSinLista =
  | `Se pide por ${"consultar_hechos" | "consultar_metrica" | "pauta_roas"}: ${string}`
  | `Cifra de resumen_del_hub: ${string}`
  | `Pendiente en el MCP: ${string}`;

/** Conceptos que no abren filas propias, con la ruta de consulta que conserva su definición canónica. */
export const CONCEPTOS_SIN_LISTA_EN_EL_MCP = {
  cupos_vendidos: "Se pide por consultar_metrica: son las líneas de skus_vendidos que ocupan un cupo, hoy.",
  llevamos: "Cifra de resumen_del_hub: es el acumulado del periodo; sus filas son las de skus_vendidos con cupo ocupa.",
  recaudado: "Cifra de resumen_del_hub: acompaña a las ventas elegidas y no tiene filas distintas.",
  por_cobrar: "Cifra de resumen_del_hub: es vendido menos recaudado para las mismas ventas.",
  comision: "Cifra de resumen_del_hub: es un porcentaje de lo recaudado más el fijo; sus líneas salen en comision_por_linea.",
  citas_del_dia: "Cifra de resumen_del_hub: son las citas de hoy.",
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
  faltan: "Cifra de resumen_del_hub: es objetivo menos cupos vendidos de la cohorte.",
  por_dia_habil: "Cifra de resumen_del_hub: reparte lo que falta entre los días hábiles restantes.",
  objetivo_del_dia: "Cifra de resumen_del_hub: reparte el objetivo mensual sobre el día.",
  proyeccion: "Cifra de resumen_del_hub: proyecta el cierre a partir del ritmo medido.",
  leads_que_hacen_falta: "Cifra de resumen_del_hub: deriva la necesidad diaria de las tasas y el objetivo.",
  cupos_con_caja: "Se pide por consultar_hechos: son ventas relacionadas con sus abonos vigentes.",
  escalera_sin_resultado: "Se pide por consultar_metrica: es una marca de los deals de la escalera, que se abre con su propio filtro.",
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
  envios_sin_id: "Se pide por pauta_roas: son los envíos de pauta cuyo origen no llega hasta el anuncio.",
  registros_sin_utm: "Se pide por consultar_hechos: son envíos agrupables por la categoría sin origen.",
  ventas_sin_anuncio: "Se pide por pauta_roas: son las ventas de los niveles que no tienen anuncio identificado.",
  embudo: "Pendiente en el MCP: ninguna herramienta cuenta las personas por paso del formulario.",
  inversion: "Cifra de resumen_del_hub: suma el gasto de todas las cuentas de Meta, sin personas que listar.",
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
 * Solo baja cuando un concepto obtiene una lista consultable propia, o pasa a pendiente porque ninguna herramienta da su cifra.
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
export const TOPE_DE_CONCEPTOS_SIN_LISTA_DEL_MCP = 51;

/** Conceptos cuya cifra ninguna herramienta devuelve. Solo baja cuando uno entra al MCP. */
export const TOPE_DE_CONCEPTOS_PENDIENTES_DEL_MCP = 1;

/** Ruta estable de cada concepto que resumen_del_hub ya devuelve; `pauta` es la fila cuya clave es la del concepto. */
export const CIFRAS_EN_EL_RESUMEN = {
  citas_del_dia: "cifras.citas.valor",
  llevamos: "norte.cohorte.vendidos",
  recaudado: "cifras.recaudado.valor",
  por_cobrar: "cifras.por_cobrar.valor",
  comision: "cifras_derivadas.comision.total_usd",
  cita_a_venta: "tasas.cita_a_venta.valor",
  show_sin_confirmar: "tasas.show_sin_confirmar.valor",
  meta: "norte.cohorte.meta",
  objetivo_cohorte: "norte.cohorte.meta",
  objetivo_de_leads: "cifras_derivadas.leads.objetivo_por_dia",
  dias_del_ritmo: "proyeccion.dias_del_ritmo.valor",
  citas_minimas: "proyeccion.citas_minimas.valor",
  objetivo_mes: "norte.metas_del_mes.meta_cupos",
  objetivo_semana: "norte.metas_del_mes.objetivo_semana",
  esperado_a_hoy: "norte.cohorte.ventana.esperado",
  faltan: "norte.cohorte.faltan",
  por_dia_habil: "norte.metas_del_mes.por_dia_habil",
  objetivo_del_dia: "norte.cohorte.ventana.meta_dinamica",
  proyeccion: "proyeccion.ventas.valor",
  leads_que_hacen_falta: "proyeccion.leads_que_hacen_falta.valor",
  descuento_promedio: "cifras_derivadas.descuento.promedio_usd",
  descuento_promedio_porcentaje: "cifras_derivadas.descuento.promedio_porcentaje",
  dias_cita_a_pago: "dias_cita_a_pago",
  perdidos_por_motivo: "perdidos",
  ticket_perdido: "perdidos",
  presupuesto: "proyeccion.presupuesto.valor",
  agendas_dia: "proyeccion.agendas_dia.valor",
  agendas_req: "proyeccion.agendas_req.valor",
  inversion_req: "proyeccion.inversion_req.valor",
  roas_proy: "proyeccion.roas_proy.valor",
  inversion: "pauta",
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

type ConceptoEnLaTablaDePauta = { [C in keyof typeof CIFRAS_EN_EL_RESUMEN]: (typeof CIFRAS_EN_EL_RESUMEN)[C] extends "pauta" ? C : never }[keyof typeof CIFRAS_EN_EL_RESUMEN];

const filaDePauta = (clave: ClavePautaSemanal) => `pauta[clave=${clave}].valor`;

type ViaSinLista = "consultar_hechos" | "consultar_metrica" | "pauta_roas" | "resumen_del_hub" | "pendiente";

export function viaDeConceptoSinLista(clave: ClaveRegistrada): ViaSinLista {
  const razon = (CONCEPTOS_SIN_LISTA_EN_EL_MCP as Partial<Record<ClaveRegistrada, RazonSinLista>>)[clave];
  if (!razon) throw new Error(`El concepto ${clave} no tiene vía de consulta registrada.`);
  if (razon.startsWith("Pendiente en el MCP")) return "pendiente";
  const pedida = /^Se pide por (\w+):/.exec(razon)?.[1] as ViaSinLista | undefined;
  return pedida ?? "resumen_del_hub";
}

export interface PedidoDeConcepto {
  /** Nula si ninguna herramienta devuelve la cifra a quien pregunta; `nota` dice por qué. */
  herramienta: string | null;
  /** Un juego de argumentos por consulta, además del programa y el periodo. */
  argumentos: { metrica?: Metrica; [argumento: string]: unknown }[];
  /** Dónde viene la cifra dentro de la respuesta. */
  campo?: string;
  /** Lo que hay que saber para leer la cifra bien: el filtro que falta escoger, qué se suma o de qué área es. */
  nota?: string;
}

const delResumen = (campo: string, nota?: string): PedidoDeConcepto => ({ herramienta: "resumen_del_hub", argumentos: [], campo, ...(nota ? { nota } : {}) });
const deTodasLasAreas = (clave: ClavePautaSemanal) => `Es de todas las áreas; solo lo de pauta, en ${filaDePauta(clave)}.`;

/**
 * Lo que la ficha del concepto no dice de su pedido. Un concepto con lista va aquí al resumen cuando su cifra oficial es la del
 * resumen: el total de la lista cuenta sus filas, que en una tasa, en un monto o en un corte no es la cifra.
 */
const PEDIDOS_PROPIOS: Partial<Record<ClaveRegistrada, Partial<PedidoDeConcepto>>> = {
  agendadas: delResumen(filaDePauta("agendas"), "Es solo lo de pauta; lo de todas las áreas, en consultar_metrica con agendas_creadas."),
  citas: delResumen("cifras.citas.valor"),
  citas_confirmadas: delResumen("cifras.citas_confirmadas.valor"),
  shows: delResumen("cifras.shows.valor"),
  asistencia: delResumen("tasas.asistencia.valor"),
  cierre_de_ventas: delResumen("tasas.cierre_de_ventas.valor", "Es de todas las áreas."),
  show_por_cita: delResumen("tasas.show_por_cita.valor", deTodasLasAreas("show_por_cita")),
  ventas_sobre_llamadas: delResumen("tasas.ventas_sobre_llamadas.valor", deTodasLasAreas("ventas_sobre_llamadas")),
  ventas_sobre_citas: delResumen("tasas.ventas_sobre_citas.valor", deTodasLasAreas("ventas_sobre_citas")),
  ventas: delResumen("cifras.ventas.valor", deTodasLasAreas("ventas")),
  skus_vendidos: delResumen("cifras.skus_vendidos.valor"),
  vendido: delResumen("cifras.vendido.valor", deTodasLasAreas("facturacion")),
  entro_a_caja: delResumen("entro_a_caja[].total", "Viene un total por moneda, sin convertir."),
  leads: delResumen("cifras_derivadas.leads.total"),
  ventas_cohorte: delResumen(filaDePauta("ventas_cohorte")),
  cupos_vendidos: { argumentos: [{ metrica: "skus_vendidos", cupo: "ocupa", periodo: "hoy" }], campo: "resumen.total" },
  citas_del_dia: { argumentos: [{ periodo: "hoy" }] },
  citas_canceladas: { argumentos: [{ metrica: "canceladas", periodo: "hoy" }] },
  llevamos: { nota: "Es de la cohorte activa; lo del mes en curso, en norte.metas_del_mes.vendidos, y lo de otro periodo o de un SKU, en consultar_metrica con skus_vendidos y cupo ocupa." },
  dias_cita_a_pago: { nota: "Son dos medianas: pago_rapido y pago_despues." },
  perdidos_por_motivo: { nota: "Viene una fila por motivo, con sus `deals`." },
  ticket_perdido: { nota: "Viene por motivo en `ticket_perdido_usd`: el total es la suma." },
  registros: { nota: "Con `tipo` llegan los completos o los parciales aparte." },
  ventas_por_escalon: { argumentos: ESCALONES.map((escalon) => ({ metrica: "escalera" as const, escalon })), nota: "Una consulta por escalón." },
  conversion_por_etapa: {
    argumentos: [{ metrica: "etapa_entraron" }, ...PASOS_DE_CONVERSION.map((etapa) => ({ metrica: "etapa_paso" as const, etapa }))],
    nota: "Una consulta por paso; los que siguen en él o se perdieron ahí salen igual con etapa_siguen y etapa_perdidos.",
  },
  deals_abiertos: { argumentos: ETAPAS_EN_ORDEN.map((etapa) => ({ metrica: "etapa_abiertos" as const, etapa })), nota: "Una consulta por etapa; las cerradas dan cero." },
  deals_sin_dueno: { argumentos: BUCKETS_DE_ANTIGUEDAD.map((antiguedad) => ({ metrica: "etapa_sin_dueno" as const, antiguedad })), nota: "Una consulta por tramo de días sin actividad." },
  // La lista cuenta deals; la cifra son días, y ninguna herramienta los devuelve.
  tiempo_en_etapa: { herramienta: null },
  escalera_sin_resultado: { argumentos: [{ metrica: "escalera", escalon: "cita_sin_resultado" }], campo: "resumen.total" },
  cupos_con_caja: {
    argumentos: [{ hecho: "abono", tamano_de_pagina: 200 }], campo: "filas[].id_del_deal",
    nota: "Cuenta cada deal una sola vez, en todas las páginas: `total` cuenta abonos.",
  },
  registros_sin_utm: {
    argumentos: [{ hecho: "envio", filtros: { area: ["sin_utm"], tipo: ["completo"] } }], campo: "total",
    nota: "Puede quedar por debajo del Hub: aquí un envío sin fuente ni medio cuyo id es de un anuncio de la pauta cuenta como Paid, y el Hub lo cuenta sin origen.",
  },
  envios_sin_id: { campo: "precision_del_origen", nota: "Es la suma de hasta_campana_o_conjunto y solo_pauta." },
  ventas_sin_anuncio: {
    argumentos: [{ nivel: "sin_anuncio" }, { nivel: "anuncio_sin_identificar" }],
    campo: "ventas, y en la segunda consulta desglose.filas[].ventas",
    nota: "Es la suma de las dos, la segunda en todas sus páginas; ahí `ventas` es el total de pauta.",
  },
};

/** Con qué herramienta, argumentos y campo se obtiene la cifra oficial de un concepto, sin mirar quién la pide. */
/**
 * La ficha de un concepto tal como la explica el MCP. Fuera de la tabla de Pauta el Hub cuenta todas las áreas,
 * así que la ficha no dice «de pauta» salvo cuando la cifra sale de pauta_roas.
 */
export function explicacionEnElMcp(clave: ClaveRegistrada, herramienta: string | null | undefined) {
  // La moneda solo fija la unidad de la ficha, no su texto: una métrica de varias monedas (Entró a caja) se explica igual en todas.
  const moneda = fichaDe(clave).monedas[0];
  return explicacionDe(clave, { ...(herramienta === "pauta_roas" ? {} : { universo: "todas" as const }), ...(moneda ? { moneda } : {}) });
}

export function comoSePide(clave: ClaveRegistrada): PedidoDeConcepto {
  const { listas } = fichaDe(clave);
  const via = listas.length > 0 ? "consultar_metrica" : viaDeConceptoSinLista(clave);
  const propio = PEDIDOS_PROPIOS[clave];
  if (via === "pendiente" || propio?.herramienta === null) {
    return { herramienta: null, argumentos: [], nota: "Todavía solo está disponible en la app; el MCP aún no devuelve esa cifra." };
  }
  const enElResumen = (CIFRAS_EN_EL_RESUMEN as Partial<Record<ClaveRegistrada, string>>)[clave];
  const campo = listas.length > 0 ? "resumen.total" : enElResumen === "pauta" ? filaDePauta(clave as ConceptoEnLaTablaDePauta) : enElResumen;
  return { herramienta: via, argumentos: listas.map((metrica) => ({ metrica })), ...(campo ? { campo } : {}), ...propio };
}

/** Los conceptos que mis_cifras devuelve a cada persona sobre su propio trabajo. */
const CIFRAS_PROPIAS: Partial<Record<ClaveRegistrada, string>> = {
  citas: "cifras.citas_agendadas.valor",
  shows: "cifras.citas_realizadas.valor",
  no_asistio: "cifras.no_shows.valor",
  ventas: "cifras.ventas.valor",
  entro_a_caja: "cifras.caja_recaudada[].total",
  comision: "cifras.comision.total",
  asistencia: "cifras.tasas.asistencia.valor",
  show_sin_confirmar: "cifras.tasas.asistencia_sin_confirmar.valor",
  cierre_de_ventas: "cifras.tasas.cierre_de_ventas.valor",
};

export interface QuienPide {
  rol: Rol | null;
  /** Nombres de las herramientas que su conexión tiene. */
  herramientas: ReadonlySet<string>;
}

/** ¿Quien pide abre esta lista por `consultar_metrica`? La misma reja de la lista del Hub (`capacidadParaMetrica`). */
export const abreLista = (metrica: Metrica, { rol, herramientas }: QuienPide) =>
  herramientas.has("consultar_metrica") && capacidadParaMetrica({ metrica, tieneOrigen: false })(rol);

/** Todas las listas que quien pide abre por `consultar_metrica`: lo que ofrece el rechazo de una métrica que no abre. */
export function listasQueAbre(quien: QuienPide): Metrica[] {
  return METRICAS_DE_LISTA.filter((metrica) => abreLista(metrica, quien));
}

/** Las listas de consultar_metrica que abren las filas del concepto a quien pregunta. */
export function listasAbiertas(clave: ClaveRegistrada, quien: QuienPide): Metrica[] {
  return fichaDe(clave).listas.filter((metrica) => abreLista(metrica, quien));
}

/** `comoSePide` para quien pregunta: solo nombra una vía que su rol puede seguir, y si no la hay, la de sus propias cifras. */
export function comoLoPide(clave: ClaveRegistrada, quien: QuienPide): PedidoDeConcepto {
  const pedido = comoSePide(clave);
  if (pedido.herramienta === null) return pedido;
  if (quien.herramientas.has(pedido.herramienta) && pedido.argumentos.every(({ metrica }) => !metrica || abreLista(metrica, quien))) return pedido;
  const propia = CIFRAS_PROPIAS[clave];
  if (propia && quien.herramientas.has("mis_cifras")) {
    return { herramienta: "mis_cifras", argumentos: [], campo: propia, nota: "Es solo lo tuyo, no lo de todo el programa." };
  }
  return { herramienta: null, argumentos: [], nota: "No está disponible con tu rol." };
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
