import { deshacerEventoMcp } from "./deshacer";
import { moverEtapaMcp } from "./mover-etapa";
import { marcarShowMcp } from "./marcar-show";
import { fijarComisionDeCloserMcp } from "./comision-de-closer";
import { corregirPersonaMcp, deshacerCorreccionDePersonaMcp } from "./corregir-persona";
import { pegarGrainMcp } from "./pegar-grain";
import { corregirResultadoMcp } from "./corregir-resultado";
import { marcarConfirmacionMcp } from "./marcar-confirmacion";
import { registrarAbonoMcp } from "./registrar-abono";
import { cambiarPlataformaDeAbonoMcp } from "./cambiar-plataforma-de-abono";
import { anularDealMcp } from "./anular-deal";
import { anularAbonoMcp } from "./anular-abono";
import { registrarDevolucionMcp } from "./registrar-devolucion";
import { anularDevolucionMcp } from "./anular-devolucion";
import { anularLlamadaMcp } from "./anular-llamada";
import { marcarFallidaMcp } from "./marcar-fallida";
import { asignarLlamadaSueltaMcp } from "./asignar-llamada-suelta";
import { reasignarDealMcp } from "./reasignar-deal";
import { reclamarDealMcp } from "./reclamar-deal";
import { registrarActividadMcp } from "./registrar-actividad";
import { anotarMcp } from "./anotar";
import { completarAgendadaMcp } from "./completar-agendada";
import { crearSkuMcp, desactivarSkuMcp, editarSkuMcp, reactivarSkuMcp } from "./skus";
import { anularLineaMcp, asignarSkuMcp, cambiarSkuMcp, editarValorLineaMcp, quitarLineaMcp } from "./lineas";
import { marcarLinkEnviadoMcp } from "./marcar-link-enviado";
import { editarAcuerdoDePagoMcp } from "./editar-acuerdo-de-pago";
import { pegarComprobanteMcp } from "./pegar-comprobante";
import { desmarcarOnboardedMcp, marcarOnboardedMcp } from "./onboarding";
import { marcarCortesiaMcp } from "./marcar-cortesia";
import { editarDealMcp } from "./editar-deal";
import { agendarLlamadaMcp } from "./agendar-llamada";
import { reagendarLlamadaMcp } from "./reagendar-llamada";
import { reclamarTodosPorSettearMcp } from "./reclamar-todos-por-settear";
import { descartarLlamadaSueltaMcp } from "./descartar-llamada-suelta";
import { crearDealDesdeSueltaMcp } from "./crear-deal-desde-suelta";
import { asignarCompraMcp } from "./asignar-compra";
import { crearPersonaMcp } from "./crear-persona";
import { crearDealMcp } from "./crear-deal";
import { confirmarContactoMcp, separarContactoMcp } from "./contactos";
import { marcarNovedadVistaMcp } from "./marcar-novedad-vista";
import { copiarObjetivosMcp, guardarObjetivoMcp, quitarObjetivoMcp } from "./objetivos";
import { guardarUmbralMcp } from "./umbrales";
import {
  activarProgramaMcp, crearProgramaMcp, desactivarProgramaMcp, editarPlantillaDelLeadMcp, editarProgramaMcp, marcarSetterPorDefectoMcp,
} from "./programa";
import { activarFuenteMcp, crearFuenteMcp, desactivarFuenteMcp, editarFuenteMcp, marcarFuentePrincipalMcp } from "./fuentes";
import {
  asignarSkuDeEnlaceDePagoMcp, crearEnlaceDePagoMcp, crearPlataformaMcp, desactivarEnlaceDePagoMcp, desvincularPlataformaMcp,
  reemplazarEnlaceDePagoMcp, vincularPlataformaMcp,
} from "./pagos";
import { reprocesarEnvioMcp } from "./reprocesar-envio";
import { guardarCierreDeVentasMcp, guardarReporteMcp } from "./reportes";
import {
  asignarCuentaDeCalendlyMcp, asignarEventoDeCalendlyMcp, cambiarCuentaAdicionalDeCalendlyMcp, configurarRepartoDeTurnosMcp,
} from "./calendly";
import { activarCuentaMetaMcp, desactivarCuentaMetaMcp, sincronizarMetaMcp, vincularCuentaMetaMcp } from "./cuentas-meta";
import { editarNotasDeCohorteMcp } from "./notas-de-cohorte";
import { desactivarTramoDePlanMcp, guardarTramoDePlanMcp } from "./plan-de-inversion";
import {
  agregarValorDeCatalogoMcp,
  borrarValorDeCatalogoMcp,
  cambiarPropiedadDeValorDeCatalogoMcp,
  desactivarValorDeCatalogoMcp,
  reactivarValorDeCatalogoMcp,
  renombrarValorDeCatalogoMcp,
} from "./catalogos";
import { borrarRecursoMcp, crearRecursoMcp, desactivarRecursoMcp, reemplazarRecursoMcp } from "./recursos";
import type { AccionMcp } from "./tipos";

export const ACCIONES = [
  moverEtapaMcp,
  deshacerEventoMcp,
  marcarShowMcp,
  pegarGrainMcp,
  corregirResultadoMcp,
  marcarConfirmacionMcp,
  registrarAbonoMcp,
  cambiarPlataformaDeAbonoMcp,
  anularDealMcp,
  anularAbonoMcp,
  registrarDevolucionMcp,
  anularDevolucionMcp,
  anularLlamadaMcp,
  marcarFallidaMcp,
  asignarLlamadaSueltaMcp,
  reasignarDealMcp,
  reclamarDealMcp,
  registrarActividadMcp,
  anotarMcp,
  completarAgendadaMcp,
  crearSkuMcp,
  editarSkuMcp,
  desactivarSkuMcp,
  reactivarSkuMcp,
  asignarSkuMcp,
  editarValorLineaMcp,
  quitarLineaMcp,
  anularLineaMcp,
  cambiarSkuMcp,
  marcarLinkEnviadoMcp,
  editarAcuerdoDePagoMcp,
  pegarComprobanteMcp,
  marcarOnboardedMcp,
  desmarcarOnboardedMcp,
  marcarCortesiaMcp,
  editarDealMcp,
  agendarLlamadaMcp,
  reagendarLlamadaMcp,
  reclamarTodosPorSettearMcp,
  descartarLlamadaSueltaMcp,
  crearDealDesdeSueltaMcp,
  asignarCompraMcp,
  crearPersonaMcp,
  crearDealMcp,
  confirmarContactoMcp,
  separarContactoMcp,
  marcarNovedadVistaMcp,
  guardarObjetivoMcp,
  quitarObjetivoMcp,
  copiarObjetivosMcp,
  guardarUmbralMcp,
  editarProgramaMcp,
  marcarSetterPorDefectoMcp,
  crearProgramaMcp,
  activarProgramaMcp,
  desactivarProgramaMcp,
  editarPlantillaDelLeadMcp,
  crearFuenteMcp,
  editarFuenteMcp,
  activarFuenteMcp,
  desactivarFuenteMcp,
  marcarFuentePrincipalMcp,
  crearPlataformaMcp,
  vincularPlataformaMcp,
  desvincularPlataformaMcp,
  crearEnlaceDePagoMcp,
  reemplazarEnlaceDePagoMcp,
  asignarSkuDeEnlaceDePagoMcp,
  desactivarEnlaceDePagoMcp,
  reprocesarEnvioMcp,
  editarNotasDeCohorteMcp,
  guardarTramoDePlanMcp,
  desactivarTramoDePlanMcp,
  agregarValorDeCatalogoMcp,
  renombrarValorDeCatalogoMcp,
  cambiarPropiedadDeValorDeCatalogoMcp,
  desactivarValorDeCatalogoMcp,
  reactivarValorDeCatalogoMcp,
  borrarValorDeCatalogoMcp,
  crearRecursoMcp,
  reemplazarRecursoMcp,
  desactivarRecursoMcp,
  borrarRecursoMcp,
  corregirPersonaMcp,
  deshacerCorreccionDePersonaMcp,
  fijarComisionDeCloserMcp,
  guardarReporteMcp,
  guardarCierreDeVentasMcp,
  vincularCuentaMetaMcp,
  activarCuentaMetaMcp,
  desactivarCuentaMetaMcp,
  sincronizarMetaMcp,
  asignarCuentaDeCalendlyMcp,
  asignarEventoDeCalendlyMcp,
  cambiarCuentaAdicionalDeCalendlyMcp,
  configurarRepartoDeTurnosMcp,
] as const satisfies readonly AccionMcp[];
export const CLAVES_DE_ACCION = ACCIONES.map((accion) => accion.clave) as [string, ...string[]];

export function accionPorClave(clave: string): AccionMcp | undefined {
  return ACCIONES.find((accion) => accion.clave === clave) as AccionMcp | undefined;
}

export type { AccionMcp, ObjetivoAccionMcp, RevisionAccionMcp } from "./tipos";
