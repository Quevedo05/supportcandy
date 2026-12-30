import { useState, useEffect, useRef } from 'react';
import { BarChart2, Download, Loader2, TrendingUp, Calendar, ShoppingBag } from 'lucide-react';
import type { MedioPago, CarpaEvento } from './carpa.types';
import { MEDIO_PAGO_LABEL } from './carpa.types';
import { ahoraAR } from './fechas';
import { csvRow, descargarCSV, slugArchivo } from './csv';
import { useEventos } from './useEventos';
import { SelectorEvento, AvisoCerrado } from './SelectorEvento';
import { usePermisosCarpa } from './permisosCarpa';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;

function authHeaders() {
  const t = localStorage.getItem('sc_token');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` };
}

function fmtPrecio(n: number | string) {
  return Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// "YYYY-MM-DD" → "DD/MM/YYYY"
function fmtFecha(s: string) {
  if (!s) return '';
  const p = String(s).slice(0, 10).split('-');
  return `${p[2]}/${p[1]}/${p[0]}`;
}

interface DiaRow     { fecha: string; total: number; ventas: number; }
interface ProdRow    { producto_id: number; nombre: string; cantidad: number; total: number; }
interface MedioRow   { medio_pago: MedioPago; total: number; ventas: number; }
interface ResumenData {
  total_general:   number;
  total_ventas:    number;
  por_dia:         DiaRow[];
  por_producto:    ProdRow[];
  por_medio_pago?: MedioRow[];   // el operativo no lo recibe (no debe poder deducir el efectivo esperado)
}

// ── Tabla genérica ────────────────────────────────────────────────────────────
function Tabla({ titulo, Icon, headers, totalRow, children }: {
  titulo: string;
  Icon: React.ElementType;
  headers: string[];
  totalRow: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 flex flex-col">
      <div className="px-5 py-3 border-b flex items-center gap-2">
        <Icon size={16} className="text-emerald-600" />
        <h3 className="font-semibold text-gray-800 text-sm">{titulo}</h3>
      </div>
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
            <tr>
              {headers.map((h, i) => (
                <th key={h} className={`px-4 py-2 font-medium ${i === 0 ? 'text-left' : 'text-right'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">{children}</tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 font-semibold bg-gray-50">{totalRow}</tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ── ResumenPage ───────────────────────────────────────────────────────────────
// Qué se consultó: evento + rango. Los datos mostrados y exportados son SIEMPRE de esta consulta.
interface Consulta { eventoId: number; desde: string; hasta: string; }
interface Cargado extends Consulta { evento: CarpaEvento; resumen: ResumenData; }

export function ResumenPage() {
  const hoy = ahoraAR().dia;   // día de Argentina (no el UTC de toISOString)
  const { eventos, error: errorEventos, porDefecto } = useEventos();
  const { puede } = usePermisosCarpa();
  const soloCaja = !puede('resumen_completo');   // Resumen de la caja actual: sin elegir evento ni fechas

  const [eventoId, setEventoId] = useState<number | null>(null);
  const [desde, setDesde]       = useState(soloCaja ? '' : hoy.slice(0, 7) + '-01');
  const [hasta, setHasta]       = useState(soloCaja ? '' : hoy);
  const [cajaInfo, setCajaInfo]   = useState<{ nombre_apertura: string; abierta_en: string } | null>(null);
  const [sinCaja, setSinCaja]     = useState(false);
  const [cargado, setCargado]   = useState<Cargado | null>(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const pedido = useRef(0);   // número de la última consulta lanzada: las respuestas de otras se descartan

  // Evento por defecto: el activo (o el más reciente si no hay activo)
  useEffect(() => {
    if (eventoId === null && porDefecto) {
      setEventoId(porDefecto.id);
      if (Number(porDefecto.activo) !== 1) rangoDe(porDefecto);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [porDefecto]);

  // Un evento cerrado se consulta por defecto en todo su rango; el activo conserva el rango del mes
  function rangoDe(ev: CarpaEvento) {
    setDesde(ev.fecha_inicio);
    setHasta(ev.fecha_fin && ev.fecha_fin < hoy ? ev.fecha_fin : hoy);
  }
  function elegirEvento(id: number) {
    setEventoId(id);
    const ev = eventos?.find(e => e.id === id);
    if (ev) {
      if (Number(ev.activo) === 1) { setDesde(hoy.slice(0, 7) + '-01'); setHasta(hoy); }
      else rangoDe(ev);
    }
  }

  async function cargar() {
    if (eventoId === null) return;
    const n = ++pedido.current;
    const consulta: Consulta = { eventoId, desde, hasta };
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams();
      if (!soloCaja) q.set('evento_id', String(eventoId));
      if (!soloCaja && desde) q.set('fecha_desde', desde);
      if (!soloCaja && hasta) q.set('fecha_hasta', hasta);
      const r = await fetch(`${API}/carpa/resumen?${q}`, { headers: authHeaders() });
      const d = await r.json();
      if (n !== pedido.current) return;               // llegó tarde: ya se pidió otra cosa
      if (!r.ok) { setCargado(null); setError(d.error ?? 'Error al cargar.'); return; }
      setSinCaja(d.sin_caja === true); setCajaInfo(d.caja ?? null);
      if (d.resumen === null || !d.evento) { setCargado(null); return; }
      setCargado({ ...consulta, evento: d.evento, resumen: d.resumen });
    } catch {
      if (n === pedido.current) { setCargado(null); setError('Error de conexión.'); }
    } finally {
      if (n === pedido.current) setLoading(false);
    }
  }

  useEffect(() => { cargar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [eventoId, desde, hasta]);

  // Solo se muestra / exporta lo que corresponde EXACTAMENTE a los filtros elegidos ahora
  const vigente = cargado !== null && cargado.eventoId === eventoId && cargado.desde === desde && cargado.hasta === hasta;
  const data = vigente ? cargado.resumen : null;
  const eventoSel = eventos?.find(e => e.id === eventoId) ?? null;
  const cerrado = eventoSel !== null && Number(eventoSel.activo) !== 1;

  function exportarCSV() {
    if (!cargado || !vigente || loading) return;
    const { resumen, evento } = cargado;
    const lines: string[] = [];
    const row = (...cells: (string | number)[]) => lines.push(csvRow(cells));

    row('Carpa — Resumen de ventas');
    row('Evento', evento.nombre, Number(evento.activo) === 1 ? 'activo' : 'cerrado');
    row('Período', cargado.desde || '(inicio)', 'hasta', cargado.hasta || '(hoy)');
    row('Total vendido', resumen.total_general, 'Ventas', resumen.total_ventas);
    lines.push('');

    lines.push('Por día');
    row('Fecha', 'Ventas', 'Total');
    for (const d of resumen.por_dia) row(fmtFecha(d.fecha), d.ventas, d.total);
    lines.push('');

    lines.push('Por producto');
    row('Producto', 'Unidades', 'Total');
    for (const p of resumen.por_producto) row(p.nombre, p.cantidad, p.total);
    lines.push('');

    lines.push('Por medio de pago');
    row('Medio de pago', 'Ventas', 'Total');
    for (const m of resumen.por_medio_pago ?? []) row(MEDIO_PAGO_LABEL[m.medio_pago] ?? m.medio_pago, m.ventas, m.total);

    descargarCSV(`carpa_resumen_${slugArchivo(evento.nombre)}_${cargado.desde}_${cargado.hasta}.csv`, lines);
  }

  if (eventos !== null && eventos.length === 0 && !errorEventos) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-gray-400">
        <BarChart2 size={48} className="mb-4 opacity-30" />
        <p className="text-lg font-medium">No hay eventos</p>
      </div>
    );
  }

  return (
    <div>
      {/* Controles */}
      {errorEventos && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errorEventos}</p>}
      {cerrado && eventoSel && <AvisoCerrado nombre={eventoSel.nombre} />}
      <div className="flex flex-wrap items-end gap-3 mb-6">
        {puede('ver_otros_eventos') && eventos && eventos.length > 0 && <SelectorEvento eventos={eventos} value={eventoId} onChange={elegirEvento} />}
        {soloCaja && <p className="self-center text-sm text-gray-600 font-medium" data-testid="titulo-resumen-caja">Resumen de la caja actual{cajaInfo ? ` · abrió ${cajaInfo.nombre_apertura} el ${fmtFecha(cajaInfo.abierta_en.slice(0, 10))} ${cajaInfo.abierta_en.slice(11, 16)}` : ''}</p>}
        {!soloCaja && <><div>
          <label className="block text-xs text-gray-500 mb-1">Desde</label>
          <input
            type="date" value={desde} onChange={e => setDesde(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Hasta</label>
          <input
            type="date" value={hasta} onChange={e => setHasta(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div></>}
        <button
          onClick={() => cargar()} disabled={loading || eventoId === null}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <TrendingUp size={14} />}
          Consultar
        </button>
        {data !== null && puede('exportar') && (
          <button
            onClick={exportarCSV} disabled={loading}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 hover:bg-gray-50 disabled:opacity-50 text-sm rounded-lg transition"
          >
            <Download size={14} /> Exportar CSV
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      {loading && (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-emerald-600" size={28} />
        </div>
      )}

      {!loading && data !== null && vigente && (
        <>
          {/* Tarjetas */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 text-gray-500 text-xs mb-2 uppercase tracking-wide">
                <TrendingUp size={14} /> Total vendido
              </div>
              <p className="text-2xl font-bold text-emerald-800">${fmtPrecio(data.total_general)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center gap-2 text-gray-500 text-xs mb-2 uppercase tracking-wide">
                <ShoppingBag size={14} /> Ventas registradas
              </div>
              <p className="text-2xl font-bold text-gray-800">{data.total_ventas}</p>
            </div>
          </div>

          {data.total_ventas === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <Calendar size={40} className="mx-auto mb-3 opacity-30" />
              <p>Sin ventas en el período seleccionado</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

              {/* Por día */}
              <Tabla
                titulo="Por día" Icon={Calendar}
                headers={['Fecha', 'Ventas', 'Total']}
                totalRow={<>
                  <td className="px-4 py-2 text-xs text-gray-500 uppercase">Total</td>
                  <td className="px-4 py-2 text-right">{data.total_ventas}</td>
                  <td className="px-4 py-2 text-right text-emerald-800">${fmtPrecio(data.total_general)}</td>
                </>}
              >
                {data.por_dia.map(d => (
                  <tr key={d.fecha} className="hover:bg-gray-50">
                    <td className="px-4 py-2 text-gray-700">{fmtFecha(d.fecha)}</td>
                    <td className="px-4 py-2 text-right text-gray-600">{d.ventas}</td>
                    <td className="px-4 py-2 text-right font-medium">${fmtPrecio(d.total)}</td>
                  </tr>
                ))}
              </Tabla>

              {/* Por producto */}
              <Tabla
                titulo="Por producto" Icon={ShoppingBag}
                headers={['Producto', 'Uds.', 'Total']}
                totalRow={<>
                  <td className="px-4 py-2 text-xs text-gray-500 uppercase">Total</td>
                  <td className="px-4 py-2 text-right">{data.por_producto.reduce((s, p) => s + p.cantidad, 0)}</td>
                  <td className="px-4 py-2 text-right text-emerald-800">${fmtPrecio(data.total_general)}</td>
                </>}
              >
                {data.por_producto.map(p => (
                  <tr key={p.producto_id} className="hover:bg-gray-50">
                    <td className="px-4 py-2 text-gray-700 max-w-[200px]">
                      <span className="block truncate" title={p.nombre}>{p.nombre}</span>
                    </td>
                    <td className="px-4 py-2 text-right text-gray-600">{p.cantidad}</td>
                    <td className="px-4 py-2 text-right font-medium">${fmtPrecio(p.total)}</td>
                  </tr>
                ))}
              </Tabla>

              {/* Por medio de pago (no se envía al operativo) */}
              {data.por_medio_pago && <Tabla
                titulo="Por medio de pago" Icon={BarChart2}
                headers={['Medio', 'Ventas', 'Total']}
                totalRow={<>
                  <td className="px-4 py-2 text-xs text-gray-500 uppercase">Total</td>
                  <td className="px-4 py-2 text-right">{data.total_ventas}</td>
                  <td className="px-4 py-2 text-right text-emerald-800">${fmtPrecio(data.total_general)}</td>
                </>}
              >
                {data.por_medio_pago?.map(m => (
                  <tr key={m.medio_pago} className="hover:bg-gray-50">
                    <td className="px-4 py-2 text-gray-700">{MEDIO_PAGO_LABEL[m.medio_pago] ?? m.medio_pago}</td>
                    <td className="px-4 py-2 text-right text-gray-600">{m.ventas}</td>
                    <td className="px-4 py-2 text-right font-medium">${fmtPrecio(m.total)}</td>
                  </tr>
                ))}
              </Tabla>}

            </div>
          )}
        </>
      )}
      {!loading && sinCaja && <p className="text-gray-500 py-10 text-center" data-testid="resumen-sin-caja">No hay una caja abierta: no hay nada para resumir.</p>}
    </div>
  );
}
