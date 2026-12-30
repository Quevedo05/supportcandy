import type { CarpaEvento } from './carpa.types';
import { fmtDia } from './fechas';

// Selector de evento para Resumen e Historial. Los cerrados se pueden consultar y exportar, solo lectura.
export function SelectorEvento({ eventos, value, onChange }: {
  eventos: CarpaEvento[];
  value: number | null;
  onChange: (id: number) => void;
}) {
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1">Evento</label>
      <select
        data-testid="selector-evento"
        value={value ?? ''}
        onChange={e => onChange(Number(e.target.value))}
        className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-xs"
      >
        {eventos.map(ev => (
          <option key={ev.id} value={ev.id}>
            {ev.nombre} ({fmtDia(ev.fecha_inicio)}{ev.fecha_fin ? ` – ${fmtDia(ev.fecha_fin)}` : ''}){Number(ev.activo) === 1 ? ' · activo' : ' · cerrado'}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AvisoCerrado({ nombre }: { nombre: string }) {
  return (
    <p data-testid="aviso-cerrado" className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
      Evento cerrado «{nombre}»: solo lectura. Se puede consultar y exportar, pero no se vende, no se mueve stock y no se anula.
    </p>
  );
}
