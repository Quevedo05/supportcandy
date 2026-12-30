import { useCallback, useEffect, useState } from 'react';
import { Loader2, Download, Landmark, X } from 'lucide-react';
import { authHeaders, type CajaCompleta } from './cajaContext';
import { usePermisosCarpa } from './permisosCarpa';
import { useEventos } from './useEventos';
import { SelectorEvento } from './SelectorEvento';
import { fmtMonto, fmtDif } from './CajaPage';
import { MEDIO_PAGO_LABEL, type MedioPago } from './carpa.types';
import { fmtDia, fmtFechaHora } from './fechas';
import { csvRow, descargarCSV, slugArchivo } from './csv';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;
const MEDIOS = Object.keys(MEDIO_PAGO_LABEL) as MedioPago[];
const RESULTADO = { cerro: 'Cerró la caja', pide_observacion: 'Faltó observación (no cerró)', esperado_cambio: 'Cambió el esperado (no cerró)' } as const;
interface Conteo { id: number; efectivo_contado: number; efectivo_esperado: number; diferencia: number; observacion: string | null; resultado: 'cerro' | 'pide_observacion' | 'esperado_cambio'; nombre: string | null; fecha: string }
interface Detalle {
  caja: CajaCompleta;
  conteos: Conteo[];
  ventas: { id: number; fecha: string; total: number; medio_pago: MedioPago; usuario_id: string; anulada: number; motivo_anulacion: string | null }[];
  retiros: { id: number; monto: number; motivo: string; usuario_id: string; fecha: string }[];
  log: { id: number; accion: string; nombre: string | null; motivo: string | null; fecha: string; detalle: { efectivo_contado?: number; diferencia?: number } | null }[];
}

export function CajasAdminPage() {
  const { puede } = usePermisosCarpa();
  const { eventos } = useEventos();
  const [eventoId, setEventoId] = useState<number | null>(null);
  const [desde, setDesde] = useState(''); const [hasta, setHasta] = useState('');
  const [cajas, setCajas] = useState<CajaCompleta[]>([]);
  const [cargando, setCargando] = useState(false); const [error, setError] = useState('');
  const [detalle, setDetalle] = useState<Detalle | null>(null);

  const cargar = useCallback(async (limit = 100) => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (eventoId) q.set('evento_id', String(eventoId));
    if (desde) q.set('desde', desde);
    if (hasta) q.set('hasta', hasta);
    const r = await fetch(`${API}/carpa/cajas?${q}`, { headers: authHeaders() });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? 'No se pudieron cargar las cajas');
    return d.cajas as CajaCompleta[];
  }, [eventoId, desde, hasta]);

  // Por defecto, el evento activo (o el más reciente)
  useEffect(() => {
    if (eventoId === null && eventos && eventos.length) setEventoId((eventos.find(e => Number(e.activo) === 1) ?? eventos[0]).id);
  }, [eventos, eventoId]);

  const recargar = useCallback(async () => {
    setCargando(true); setError('');
    try { setCajas(await cargar()); } catch (e) { setError((e as Error).message); } finally { setCargando(false); }
  }, [cargar]);
  useEffect(() => { recargar(); }, [recargar]);

  const abrirDetalle = async (id: number) => {
    const r = await fetch(`${API}/carpa/cajas/${id}`, { headers: authHeaders() });
    const d = await r.json();
    if (r.ok) setDetalle(d); else setError(d.error ?? 'Error');
  };

  const filaCsv = (c: CajaCompleta) => [fmtDia(c.dia), c.evento_nombre ?? '', c.nombre_apertura, c.efectivo_base,
    ...MEDIOS.map(m => c.por_medio[m]?.total ?? 0), c.total_retiros, c.efectivo_esperado, c.efectivo_contado ?? '', c.diferencia ?? '', c.estado === 'abierta' ? 'abierta' : 'cerrada', c.observacion_cierre ?? '', c.primer_conteo?.efectivo_contado ?? '', c.cantidad_conteos ?? 0, c.conteo_cambio ? 'Sí' : 'No'];
  const encabezado = ['Fecha', 'Evento', 'Abrió', 'Base', ...MEDIOS.map(m => `Ventas ${MEDIO_PAGO_LABEL[m]}`), 'Retiros', 'Esperado', 'Contado (final)', 'Diferencia', 'Estado', 'Observación', 'Primer conteo', 'Cantidad de conteos', 'Conteo cambió'];
  const exportarLista = async () => {
    try {
      const todas = await cargar(500);
      descargarCSV('carpa_cajas.csv', [csvRow(['Carpa — Cajas']), csvRow(['Desde', desde || '(inicio)', 'Hasta', hasta || '(fin)']), '', csvRow(encabezado), ...todas.map(c => csvRow(filaCsv(c)))]);
    } catch (e) { setError((e as Error).message); }
  };
  const exportarDetalle = (d: Detalle) => {
    const c = d.caja;
    descargarCSV(`carpa_caja_${c.dia}_${slugArchivo(c.nombre_apertura)}.csv`, [
      csvRow(['Carpa — Detalle de caja']), csvRow(encabezado), csvRow(filaCsv(c)), '',
      csvRow(['Ventas']), csvRow(['N°', 'Fecha', 'Medio de pago', 'Total', 'Anulada', 'Motivo anulación']),
      ...d.ventas.map(v => csvRow([v.id, fmtFechaHora(v.fecha), MEDIO_PAGO_LABEL[v.medio_pago], v.total, v.anulada ? 'Sí' : 'No', v.motivo_anulacion ?? ''])), '',
      csvRow(['Retiros']), csvRow(['Fecha', 'Monto', 'Motivo']), ...d.retiros.map(x => csvRow([fmtFechaHora(x.fecha), x.monto, x.motivo])), '',
      csvRow(['Conteos de efectivo (todos los enviados al cerrar)']), csvRow(['Fecha', 'Usuario', 'Contado', 'Esperado en ese momento', 'Diferencia', 'Resultado', 'Observación']),
      ...d.conteos.map(k => csvRow([fmtFechaHora(k.fecha), k.nombre ?? '', k.efectivo_contado, k.efectivo_esperado, k.diferencia, RESULTADO[k.resultado], k.observacion ?? ''])),
    ]);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 mb-5">
        {eventos && eventos.length > 0 && <SelectorEvento eventos={eventos} value={eventoId} onChange={setEventoId} />}
        <div><label className="block text-xs text-gray-500 mb-1">Desde</label><input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm" /></div>
        <div><label className="block text-xs text-gray-500 mb-1">Hasta</label><input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm" /></div>
        {(desde || hasta) && <button onClick={() => { setDesde(''); setHasta(''); }} className="text-sm text-gray-500 hover:underline pb-2">Limpiar</button>}
        {puede('exportar') && <button onClick={exportarLista} className="flex items-center gap-2 px-4 py-2 border border-gray-300 hover:bg-gray-50 text-sm rounded-lg"><Download size={14} /> Exportar CSV</button>}
      </div>
      {error && <p className="text-sm text-red-600 mb-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      {cargando ? <div className="flex justify-center py-16"><Loader2 className="animate-spin text-emerald-600" size={28} /></div> : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
          <table className="w-full text-sm" data-testid="tabla-cajas">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase"><tr>
              {['Fecha', 'Abrió', 'Base', ...MEDIOS.map(m => MEDIO_PAGO_LABEL[m]), 'Retiros', 'Esperado', 'Contado (final)', 'Diferencia', 'Estado', 'Observación'].map(h => <th key={h} className="px-3 py-3 text-left font-medium whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {cajas.length === 0 && <tr><td colSpan={14} className="px-4 py-10 text-center text-gray-400"><Landmark className="mx-auto mb-2 opacity-30" />Sin cajas</td></tr>}
              {cajas.map(c => (
                <tr key={c.id} onClick={() => abrirDetalle(c.id)} className="hover:bg-gray-50 cursor-pointer">
                  <td className="px-3 py-2 whitespace-nowrap">{fmtDia(c.dia)}{c.evento_nombre && <span className="block text-xs text-gray-400">{c.evento_nombre}</span>}</td>
                  <td className="px-3 py-2">{c.nombre_apertura}</td>
                  <td className="px-3 py-2 text-right">${fmtMonto(c.efectivo_base)}</td>
                  {MEDIOS.map(m => <td key={m} className="px-3 py-2 text-right">${fmtMonto(c.por_medio[m]?.total ?? 0)}</td>)}
                  <td className="px-3 py-2 text-right">${fmtMonto(c.total_retiros)}</td>
                  <td className="px-3 py-2 text-right font-medium">${fmtMonto(c.efectivo_esperado)}</td>
                  <td className="px-3 py-2 text-right">{c.efectivo_contado === null ? '—' : `$${fmtMonto(c.efectivo_contado)}`}
                    {c.conteo_cambio && c.primer_conteo && <span className="block text-xs text-amber-700 bg-amber-50 rounded px-1" data-testid="conteo-cambio" title="El conteo final es distinto del primero">1.º conteo ${fmtMonto(c.primer_conteo.efectivo_contado)}</span>}</td>
                  <td className={`px-3 py-2 text-right font-medium ${(c.diferencia ?? 0) !== 0 ? 'text-red-600' : ''}`}>{c.diferencia === null ? '—' : fmtDif(c.diferencia)}</td>
                  <td className="px-3 py-2">{c.estado === 'abierta' ? <span className="text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">Abierta</span> : <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Cerrada{c.veces_reabierta > 0 ? ` (reabierta ${c.veces_reabierta}×)` : ''}</span>}</td>
                  <td className="px-3 py-2 text-gray-500 max-w-[14rem] truncate">{c.observacion_cierre ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {detalle && <DetalleCaja d={detalle} onClose={() => setDetalle(null)} onCambio={async () => { await recargar(); await abrirDetalle(detalle.caja.id); }} onExportar={puede('exportar') ? () => exportarDetalle(detalle) : undefined} puedeReabrir={puede('cajas_reabrir')} />}
    </div>
  );
}

function DetalleCaja({ d, onClose, onCambio, onExportar, puedeReabrir }: { d: Detalle; onClose: () => void; onCambio: () => void; onExportar?: () => void; puedeReabrir: boolean }) {
  const c = d.caja;
  const [reabriendo, setReabriendo] = useState(false); const [motivo, setMotivo] = useState(''); const [err, setErr] = useState('');
  const reabrir = async () => {
    setErr('');
    const r = await fetch(`${API}/carpa/cajas/${c.id}/reabrir`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ motivo }) });
    const j = await r.json();
    if (!r.ok) { setErr(j.error ?? 'No se pudo reabrir'); return; }
    setReabriendo(false); setMotivo(''); onCambio();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col" data-testid="detalle-caja">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold">Caja del {fmtDia(c.dia)} · {c.nombre_apertura}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto px-6 py-4 text-sm space-y-4">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1">
            <span>Abierta: {fmtFechaHora(c.abierta_en)}</span><span>Cerrada: {c.cerrada_en ? `${fmtFechaHora(c.cerrada_en)} (${c.nombre_cierre ?? ''})` : '—'}</span>
            <span>Base: ${fmtMonto(c.efectivo_base)}</span><span>Retiros: ${fmtMonto(c.total_retiros)}</span>
            <span>Esperado: <b>${fmtMonto(c.efectivo_esperado)}</b></span><span>Contado: {c.efectivo_contado === null ? '—' : <b>${fmtMonto(c.efectivo_contado)}</b>}</span>
            <span>Diferencia: {c.diferencia === null ? '—' : <b>{fmtDif(c.diferencia)}</b>}</span><span>Total vendido: ${fmtMonto(c.total_ventas)}</span>
          </div>
          {c.observacion_cierre && <p className="text-gray-600">Observación: {c.observacion_cierre}</p>}
          {d.conteos.length > 0 && (
            <div data-testid="conteos">
              <h3 className="font-medium mb-1">Conteos de efectivo ({d.conteos.length})</h3>
              {c.conteo_cambio && c.primer_conteo && (
                <p className="mb-2 rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-amber-900" data-testid="aviso-conteo-cambio">
                  El conteo cambió: el primero fue ${fmtMonto(c.primer_conteo.efectivo_contado)} y el final ${fmtMonto(c.efectivo_contado ?? 0)}.
                </p>
              )}
              <table className="w-full text-xs"><tbody>{d.conteos.map((k, i) => (
                <tr key={k.id} className="border-b border-gray-100">
                  <td className="py-1 text-gray-400">{i === 0 ? '1.º' : i === d.conteos.length - 1 ? 'Último' : ''}</td>
                  <td>{fmtFechaHora(k.fecha)}</td><td>{k.nombre ?? ''}</td>
                  <td className="text-right">contó ${fmtMonto(k.efectivo_contado)}</td>
                  <td className="text-right">esperado ${fmtMonto(k.efectivo_esperado)}</td>
                  <td className="text-right">{fmtDif(k.diferencia)}</td>
                  <td className="pl-3 text-gray-500">{RESULTADO[k.resultado]}{k.observacion ? ` · ${k.observacion}` : ''}</td>
                </tr>
              ))}</tbody></table>
            </div>
          )}
          <div><h3 className="font-medium mb-1">Ventas ({d.ventas.length})</h3>
            <table className="w-full text-xs"><tbody>{d.ventas.map(v => (
              <tr key={v.id} className={`border-b border-gray-100 ${v.anulada ? 'opacity-50 line-through' : ''}`}><td className="py-1">#{String(v.id).padStart(6, '0')}</td><td>{fmtFechaHora(v.fecha)}</td><td>{MEDIO_PAGO_LABEL[v.medio_pago]}</td><td className="text-right">${fmtMonto(v.total)}</td><td className="text-right no-underline">{v.anulada ? `Anulada: ${v.motivo_anulacion ?? ''}` : ''}</td></tr>
            ))}</tbody></table></div>
          {d.retiros.length > 0 && <div><h3 className="font-medium mb-1">Retiros</h3><ul className="list-disc pl-5">{d.retiros.map(x => <li key={x.id}>${fmtMonto(x.monto)} · {x.motivo} · {fmtFechaHora(x.fecha)}</li>)}</ul></div>}
          {d.log.length > 0 && <div><h3 className="font-medium mb-1">Reaperturas</h3><ul className="list-disc pl-5">{d.log.map(l => <li key={l.id}>{fmtFechaHora(l.fecha)} · {l.nombre ?? ''} · {l.motivo}{l.detalle ? ` (cierre anterior: contado $${fmtMonto(l.detalle.efectivo_contado ?? 0)}, diferencia $${fmtMonto(l.detalle.diferencia ?? 0)})` : ''}</li>)}</ul></div>}
          {reabriendo && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
              <label className="block text-sm font-medium mb-1">Motivo de la reapertura *</label>
              <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" value={motivo} onChange={e => setMotivo(e.target.value)} autoFocus />
              {err && <p className="text-sm text-red-600 mt-1">{err}</p>}
              <div className="flex gap-2 mt-2"><button onClick={reabrir} disabled={!motivo.trim()} className="px-3 py-1.5 bg-amber-600 text-white text-sm rounded-lg disabled:opacity-50">Reabrir caja</button><button onClick={() => setReabriendo(false)} className="px-3 py-1.5 border text-sm rounded-lg">Cancelar</button></div>
            </div>
          )}
        </div>
        <div className="flex gap-2 justify-end px-6 py-3 border-t">
          {onExportar && <button onClick={onExportar} className="flex items-center gap-2 px-3 py-2 border border-gray-300 hover:bg-gray-50 text-sm rounded-lg"><Download size={14} /> Exportar detalle</button>}
          {puedeReabrir && c.estado === 'cerrada' && !reabriendo && <button onClick={() => setReabriendo(true)} className="px-3 py-2 border border-amber-400 text-amber-800 hover:bg-amber-50 text-sm rounded-lg">Reabrir caja</button>}
        </div>
      </div>
    </div>
  );
}
