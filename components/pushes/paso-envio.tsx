"use client";

import type { Borrador, Cambiar } from "@/components/pushes/borrador";
import { campoSelect, Etiqueta } from "@/components/media/dialogo-de-media";
import { Input } from "@/components/ui/input";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { DIAS_DE_LA_CITA, DIAS_MAXIMOS, MOMENTOS, saleAlInstante, UNIDADES } from "@/lib/pushes/vocabulario";

const llaves = <T extends string>(registro: Record<T, string>) => Object.keys(registro) as T[];

function Opciones<T extends string | number>({ titulo, ayuda, opciones, elegidas, onCambio }: {
  titulo: string; ayuda: string; opciones: { valor: T; nombre: string }[]; elegidas: T[]; onCambio: (elegidas: T[]) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-medium text-muted-foreground">{titulo}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {opciones.map(({ valor, nombre }) => (
          <label key={valor} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox" className="size-4 accent-primary" checked={elegidas.includes(valor)}
              onChange={(e) => onCambio(e.target.checked ? [...elegidas, valor] : elegidas.filter((otra) => otra !== valor))}
            />
            {nombre}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{ayuda}</p>
    </fieldset>
  );
}

export function PasoEnvio({ borrador, cambiar }: { borrador: Borrador; cambiar: Cambiar }) {
  const { momento, forma } = borrador;
  const conTiempo = !saleAlInstante(momento);
  const sentido = momento === "antes" ? "antes" : "después";
  return (
    <div className="space-y-4">
      <Etiqueta texto="Nombre" ayuda="Solo lo ve tu equipo.">
        <Input required maxLength={80} value={borrador.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} />
      </Etiqueta>

      <div className="grid gap-4 sm:grid-cols-2">
        <Etiqueta texto="Cuándo sale">
          <select className={campoSelect} value={momento} onChange={(e) => cambiar({ momento: e.target.value as Borrador["momento"] })}>
            {llaves(MOMENTOS).map((valor) => <option key={valor} value={valor}>{MOMENTOS[valor]}</option>)}
          </select>
        </Etiqueta>
        {conTiempo ? (
          <Etiqueta texto="Contado como">
            <select className={campoSelect} value={forma} onChange={(e) => cambiar({ forma: e.target.value as Borrador["forma"] })}>
              <option value="hora">Un día, a una hora fija</option>
              <option value="tiempo">Un tiempo exacto {sentido} de la cita</option>
            </select>
          </Etiqueta>
        ) : null}
        {conTiempo && forma === "hora" ? (
          <>
            <Etiqueta texto={`Días ${sentido}`} ayuda="0 es el mismo día de la cita.">
              <Input required type="number" min={0} max={DIAS_MAXIMOS} step={1} value={borrador.dias} onChange={(e) => cambiar({ dias: e.target.value })} />
            </Etiqueta>
            <Etiqueta texto="Hora" ayuda="Hora de Bogotá.">
              <Input required type="time" value={borrador.hora} onChange={(e) => cambiar({ hora: e.target.value })} />
            </Etiqueta>
          </>
        ) : null}
        {conTiempo && forma === "tiempo" ? (
          <>
            <Etiqueta texto="Cantidad">
              <Input required type="number" min={1} step={1} value={borrador.cantidad} onChange={(e) => cambiar({ cantidad: e.target.value })} />
            </Etiqueta>
            <Etiqueta texto="Unidad" ayuda={`Hasta ${DIAS_MAXIMOS} días.`}>
              <select className={campoSelect} value={borrador.unidad} onChange={(e) => cambiar({ unidad: e.target.value as Borrador["unidad"] })}>
                {UNIDADES.map(({ unidad, varios }) => <option key={unidad} value={unidad}>{varios}</option>)}
              </select>
            </Etiqueta>
          </>
        ) : null}
      </div>

      <Opciones
        titulo="Día de la cita" ayuda="Sin marcar ninguno, sale para citas de cualquier día."
        opciones={DIAS_DE_LA_CITA} elegidas={borrador.diasSemana} onCambio={(diasSemana) => cambiar({ diasSemana })}
      />
      {conTiempo ? (
        <Etiqueta texto="Confirmación de la cita">
          <select className={campoSelect} value={borrador.confirmacion} onChange={(e) => cambiar({ confirmacion: e.target.value as Borrador["confirmacion"] })}>
            <option value="">Haya confirmado o no</option>
            <option value="sin_confirmar">Solo a quien no ha confirmado</option>
            <option value="confirmada">Solo a quien ya confirmó</option>
          </select>
        </Etiqueta>
      ) : null}
      {momento === "despues" ? (
        <Opciones
          titulo="Resultado de la cita" ayuda="Sin marcar ninguno, sale con cualquier resultado."
          opciones={llaves(ETIQUETA_DE_RESULTADO).map((valor) => ({ valor, nombre: ETIQUETA_DE_RESULTADO[valor] }))}
          elegidas={borrador.resultados} onCambio={(resultados) => cambiar({ resultados })}
        />
      ) : null}
      <Etiqueta texto="No enviar si recibió otro push hace menos de (horas)" ayuda="Opcional. Vacío, sale siempre.">
        <Input type="number" min={1} max={720} step={1} value={borrador.freno} onChange={(e) => cambiar({ freno: e.target.value })} />
      </Etiqueta>
      <p className="text-sm text-muted-foreground">Esto aplica apenas guardas y no pasa por revisión de Meta.</p>
    </div>
  );
}
