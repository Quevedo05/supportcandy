import { useState, useEffect, useMemo } from 'react';
import { Download, FileText, TrendingUp, MapPin, Package, BarChart2, AlertTriangle, ShieldAlert } from 'lucide-react';

const API_URL = (import.meta.env as any).VITE_API_URL || 'http://localhost:3000/api';
function getToken() { return localStorage.getItem('sc_token') || ''; }

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface Producto { codigo: number; nombre: string; cant_bultos: number; kg_bulto: number; kg_totales: number; }

interface Ingreso {
  id: string;
  numero: string;
  barreraNombre: string;
  inspectorNombre: string;
  fechaHora: string;
  actaTipo: string;
  tipoProducto: string | null;
  procedenteDe: string | null;
  destino: string | null;
  productos: Producto[];
  noPago: boolean;
  montoNoPago: number | null;
  pagoEstado: string;
  interesadoNombre: string | null;
  interesadoProvincia: string | null;
}

type Periodo = 'semana' | 'mes' | 'año' | 'custom';

// ── Helpers de fecha ──────────────────────────────────────────────────────────

function isoHoy() { return new Date().toISOString().slice(0, 10); }

function isoLunes() {
  const d = new Date();
  d.setDate(d.getDate() - (d.getDay() === 0 ? 6 : d.getDay() - 1));
  return d.toISOString().slice(0, 10);
}

function isoPrimerMes() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function isoPrimerAnio() { return `${new Date().getFullYear()}-01-01`; }

function fmtNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + ' mill.';
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + ' mil';
  return n.toLocaleString('es-AR');
}

function fmtMonto(n: number): string {
  return '$' + n.toLocaleString('es-AR', { minimumFractionDigits: 0 });
}

function numCsv(n: number | string | undefined | null): string {
  if (n == null || n === '' || Number(n) === 0) return '';
  return String(Number(n)).replace('.', ',');
}

// ── Labels ────────────────────────────────────────────────────────────────────

const TIPO_LABEL: Record<string, string> = {
  inspeccion: 'Inspección', rechazo: 'Rechazo', decomiso: 'Decomiso',
  infraccion: 'Infracción', constatacion: 'Constatación',
};


const PROD_LABEL: Record<string, string> = { carnico: 'Cárnico', vegetal: 'Vegetal' };

// ── Gráfico de barras SVG ─────────────────────────────────────────────────────

type PuntoDato = { label: string; total: number; rechazos: number };

function GraficoBarras({ datos }: { datos: PuntoDato[] }) {
  if (datos.length === 0) return null;
  const W = 600; const CHART_H = 80; const LABEL_H = 16; const TOTAL_H = CHART_H + LABEL_H;
  const maxVal = Math.max(...datos.map(d => d.total), 1);
  const n = datos.length;
  const groupW = (W - 16) / n;
  const barW = Math.min(18, Math.max(3, groupW * 0.38));
  const mostrarLabels = n <= 32;
  return (
    <svg viewBox={`0 0 ${W} ${TOTAL_H}`} className="w-full" style={{ height: TOTAL_H + 4 }}>
      {datos.map((d, i) => {
        const gx = 8 + i * groupW;
        const cx = gx + groupW / 2;
        const ha = Math.max(2, (d.total / maxVal) * CHART_H);
        const hb = d.rechazos > 0 ? Math.max(2, (d.rechazos / maxVal) * CHART_H) : 0;
        return (
          <g key={i}>
            <rect x={cx - barW - 1} y={CHART_H - ha} width={barW} height={ha} fill="#3b82f6" rx="1.5" />
            {hb > 0 && <rect x={cx + 1} y={CHART_H - hb} width={barW} height={hb} fill="#ef4444" rx="1.5" />}
            {mostrarLabels && (
              <text x={cx} y={TOTAL_H - 2} textAnchor="middle" fontSize="7.5" fill="#9ca3af">{d.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ── Exportar CSV ──────────────────────────────────────────────────────────────

function exportarCSV(ingresos: Ingreso[], label: string) {
  const headers = [
    'N°', 'FECHA', 'HORA', 'N° ACTA', 'TIPO ACTA', 'TIPO PRODUCTO',
    'BARRERA', 'INSPECTOR', 'PROCEDENTE DE', 'DESTINO',
    'INTERESADO', 'PROVINCIA INTERESADO',
    'PRODUCTO', 'BULTOS', 'KG',
    'NO PAGO', 'MONTO', 'ESTADO PAGO',
  ];
  const rows: (string | number)[][] = [];
  let n = 0;
  for (const ing of ingresos) {
    const fecha = ing.fechaHora.slice(0, 10);
    const hora  = ing.fechaHora.slice(11, 16);
    if ((ing.productos || []).length === 0) {
      n++;
      rows.push([
        n, fecha, hora, ing.numero,
        TIPO_LABEL[ing.actaTipo] || ing.actaTipo,
        PROD_LABEL[ing.tipoProducto || ''] || ing.tipoProducto || '',
        ing.barreraNombre, ing.inspectorNombre,
        ing.procedenteDe || '', ing.destino || '',
        ing.interesadoNombre || '', ing.interesadoProvincia || '',
        '', '', '',
        ing.noPago ? 'Sí' : 'No',
        numCsv(ing.montoNoPago), ing.pagoEstado || '',
      ]);
    } else {
      for (const prod of ing.productos) {
        n++;
        rows.push([
          n, fecha, hora, ing.numero,
          TIPO_LABEL[ing.actaTipo] || ing.actaTipo,
          PROD_LABEL[ing.tipoProducto || ''] || ing.tipoProducto || '',
          ing.barreraNombre, ing.inspectorNombre,
          ing.procedenteDe || '', ing.destino || '',
          ing.interesadoNombre || '', ing.interesadoProvincia || '',
          prod.nombre, numCsv(prod.cant_bultos), numCsv(prod.kg_totales),
          ing.noPago ? 'Sí' : 'No',
          numCsv(ing.montoNoPago), ing.pagoEstado || '',
        ]);
      }
    }
  }
  const csv = [headers, ...rows]
    .map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `reporte-entrada-${label}-${isoHoy()}.csv`;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

// ── Exportar PDF ──────────────────────────────────────────────────────────────

function exportarPDF(
  ingresos: Ingreso[],
  desde: string, hasta: string,
  stats: ReturnType<typeof calcStats>,
  label: string,
  filtros: { tipos: string[]; productos: string[] },
) {
  const generadoEn = new Date().toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const total = ingresos.length;

  const filaProductos = stats.productoRanking.map(([nombre, d], idx) => `<tr>
    <td>${idx + 1}. ${nombre}</td>
    <td style="text-align:center">${d.actas}</td>
    <td style="text-align:right">${d.bultos > 0 ? d.bultos.toLocaleString('es-AR') : '-'}</td>
    <td style="text-align:right">${d.kg > 0 ? d.kg.toLocaleString('es-AR') : '-'}</td>
  </tr>`).join('');

  const filaBarreras = Object.entries(stats.byBarrera)
    .sort((a, b) => b[1] - a[1])
    .map(([bar, n]) => `<tr><td>${bar}</td><td style="text-align:center;font-weight:700">${n}</td></tr>`)
    .join('');

  const filaProcedencia = Object.entries(stats.byProcedencia)
    .sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([proc, n]) => `<tr><td>${proc}</td><td style="text-align:center;font-weight:700">${n}</td></tr>`)
    .join('');

  const filtroTexto = [
    ...(filtros.tipos.length > 0 ? [`Tipo: ${filtros.tipos.map(t => TIPO_LABEL[t] || t).join(', ')}`] : []),
    ...(filtros.productos.length > 0 ? [`Producto: ${filtros.productos.map(p => PROD_LABEL[p] || p).join(', ')}`] : []),
  ].join(' | ');

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"/>
<title>Reporte Entrada — ${label}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Segoe UI',Arial,sans-serif;font-size:11px;color:#111;padding:24px 32px}
  h1{font-size:18px;font-weight:800;color:#1d4ed8}
  h2{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#374151;margin:20px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px}
  .header{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:20px;border-bottom:2px solid #1d4ed8;padding-bottom:12px}
  .header-right{text-align:right;color:#6b7280;font-size:10px;line-height:1.6}
  .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:4px}
  .kpi{border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;background:#f9fafb}
  .kpi .val{font-size:22px;font-weight:800;line-height:1;color:#111827}
  .kpi .lbl{font-size:10px;color:#6b7280;margin-top:3px}
  .kpi.red .val{color:#dc2626} .kpi.orange .val{color:#ea580c} .kpi.blue .val{color:#1d4ed8}
  .kpi.yellow .val{color:#d97706} .kpi.gray .val{color:#374151}
  .kpis2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:4px}
  .alert{background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 14px;margin-bottom:4px}
  .alert .val{font-size:20px;font-weight:800;color:#dc2626}
  table{width:100%;border-collapse:collapse;font-size:10.5px}
  th{background:#f3f4f6;text-align:left;padding:6px 8px;font-weight:700;color:#374151}
  td{padding:5px 8px;border-bottom:1px solid #f3f4f6;color:#1f2937}
  tr:last-child td{border-bottom:none}
  .footer{margin-top:28px;border-top:1px solid #e5e7eb;padding-top:8px;color:#9ca3af;font-size:9px;text-align:center}
  @media print{body{padding:16px 20px}@page{margin:1cm;size:A4}}
</style></head><body>
<div class="header">
  <div>
    <h1>SAVEAN — Reporte de Entrada</h1>
    <p style="color:#6b7280;margin-top:4px;font-size:10px">Agencia de Calidad San Juan</p>
    ${filtroTexto ? `<p style="margin-top:6px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:3px 8px;font-size:9px;color:#1d4ed8;display:inline-block">${filtroTexto}</p>` : ''}
  </div>
  <div class="header-right">
    <p><strong>Período:</strong> ${desde} al ${hasta}</p>
    <p><strong>Generado:</strong> ${generadoEn}</p>
    <p><strong>Total actas:</strong> ${total}</p>
  </div>
</div>

<h2>Resumen por tipo de acta</h2>
<div class="kpis">
  <div class="kpi blue"><div class="val">${stats.byTipo['inspeccion'] ?? 0}</div><div class="lbl">Inspecciones</div></div>
  <div class="kpi red"><div class="val">${stats.byTipo['rechazo'] ?? 0}</div><div class="lbl">Rechazos</div></div>
  <div class="kpi orange"><div class="val">${stats.byTipo['decomiso'] ?? 0}</div><div class="lbl">Decomisos</div></div>
  <div class="kpi yellow"><div class="val">${stats.byTipo['infraccion'] ?? 0}</div><div class="lbl">Infracciones</div></div>
  <div class="kpi gray"><div class="val">${stats.byTipo['constatacion'] ?? 0}</div><div class="lbl">Constataciones</div></div>
  <div class="kpi gray"><div class="val">${total}</div><div class="lbl">Total actas</div></div>
</div>

${stats.totalKg > 0 ? `
<h2>Volumen total inspeccionado</h2>
<div class="kpis2">
  <div class="kpi"><div class="val">${stats.totalKg.toLocaleString('es-AR')}</div><div class="lbl">Kg totales inspeccionados</div></div>
  ${stats.totalNoPago > 0 ? `<div class="alert"><div class="val">${fmtMonto(stats.montoNoPago)}</div><div class="lbl">Monto pendiente de cobro (${stats.totalNoPago} actas)</div></div>` : ''}
</div>` : ''}

${stats.productoRanking.length > 0 ? `
<h2>Productos más frecuentes</h2>
<table>
  <thead><tr><th>Producto</th><th style="text-align:center">Actas</th><th style="text-align:right">Bultos</th><th style="text-align:right">Kg</th></tr></thead>
  <tbody>${filaProductos}</tbody>
</table>` : ''}

${filaBarreras ? `
<h2>Actividad por barrera</h2>
<table>
  <thead><tr><th>Barrera</th><th style="text-align:center">Actas</th></tr></thead>
  <tbody>${filaBarreras}</tbody>
</table>` : ''}

${filaProcedencia ? `
<h2>Principales procedencias</h2>
<table>
  <thead><tr><th>Procedente de</th><th style="text-align:center">Vehículos</th></tr></thead>
  <tbody>${filaProcedencia}</tbody>
</table>` : ''}

<div class="footer">Sistema SAVEAN — Agencia de Calidad San Juan &nbsp;|&nbsp; Reporte generado el ${generadoEn}</div>
</body></html>`;

  const ventana = window.open('', '_blank', 'width=900,height=700');
  if (!ventana) return;
  ventana.document.write(html);
  ventana.document.close();
  ventana.onload = () => { ventana.focus(); ventana.print(); };
}

// ── Función de cálculo de stats (reutilizable en PDF) ─────────────────────────

function calcStats(ingresos: Ingreso[]) {
  const byTipo: Record<string, number>     = {};
  const byBarrera: Record<string, number>  = {};
  const byProcedencia: Record<string, number> = {};
  const byDestino: Record<string, number>  = {};
  const byProducto: Record<string, { actas: number; bultos: number; kg: number }> = {};
  let totalKg = 0;
  let totalNoPago = 0;
  let montoNoPago = 0;

  for (const ing of ingresos) {
    byTipo[ing.actaTipo] = (byTipo[ing.actaTipo] ?? 0) + 1;

    const bar = ing.barreraNombre || 'Sin asignar';
    byBarrera[bar] = (byBarrera[bar] ?? 0) + 1;

    if (ing.procedenteDe) byProcedencia[ing.procedenteDe] = (byProcedencia[ing.procedenteDe] ?? 0) + 1;
    if (ing.destino)      byDestino[ing.destino] = (byDestino[ing.destino] ?? 0) + 1;

    for (const prod of (ing.productos || [])) {
      const nombre = prod.nombre || 'Sin especificar';
      if (!byProducto[nombre]) byProducto[nombre] = { actas: 0, bultos: 0, kg: 0 };
      byProducto[nombre].actas++;
      byProducto[nombre].bultos += Number(prod.cant_bultos || 0);
      byProducto[nombre].kg     += Number(prod.kg_totales  || 0);
      totalKg += Number(prod.kg_totales || 0);
    }

    if (ing.noPago && ing.pagoEstado === 'pendiente') {
      totalNoPago++;
      montoNoPago += Number(ing.montoNoPago || 0);
    }
  }

  const productoRanking = Object.entries(byProducto)
    .sort((a, b) => b[1].kg > 0 ? b[1].kg - a[1].kg : b[1].actas - a[1].actas)
    .slice(0, 10);

  return { byTipo, byBarrera, byProcedencia, byDestino, productoRanking, totalKg, totalNoPago, montoNoPago };
}

// ── Componente principal ──────────────────────────────────────────────────────

export function ReportesEntrada() {
  const [ingresos, setIngresos] = useState<Ingreso[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');

  const [periodo, setPeriodo]       = useState<Periodo>('mes');
  const [customDesde, setCustomDesde] = useState(isoPrimerMes());
  const [customHasta, setCustomHasta] = useState(isoHoy());
  const [tipoFiltro, setTipoFiltro]   = useState<string[]>([]);
  const [prodFiltro, setProdFiltro]   = useState<string[]>([]);

  useEffect(() => {
    setLoading(true);
    fetch(`${API_URL}/savean/entrada/ingresos`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(data => { setIngresos(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => { setError('No se pudo cargar los datos de entrada.'); setLoading(false); });
  }, []);

  const [desde, hasta] = useMemo((): [string, string] => {
    const hoy = isoHoy();
    if (periodo === 'semana') return [isoLunes(), hoy];
    if (periodo === 'mes')    return [isoPrimerMes(), hoy];
    if (periodo === 'año')    return [isoPrimerAnio(), hoy];
    return [customDesde, customHasta];
  }, [periodo, customDesde, customHasta]);

  const ingresosFiltrados = useMemo(() => ingresos.filter(ing => {
    const f = ing.fechaHora?.slice(0, 10) ?? '';
    if (f < desde || f > hasta) return false;
    if (tipoFiltro.length > 0 && !tipoFiltro.includes(ing.actaTipo)) return false;
    if (prodFiltro.length > 0 && !prodFiltro.includes(ing.tipoProducto || '')) return false;
    return true;
  }), [ingresos, desde, hasta, tipoFiltro, prodFiltro]);

  const stats = useMemo(() => calcStats(ingresosFiltrados), [ingresosFiltrados]);

  // Tendencia
  const tendencia = useMemo((): PuntoDato[] => {
    const spanMs  = new Date(hasta).getTime() - new Date(desde).getTime();
    const spanDias = spanMs / (1000 * 60 * 60 * 24);
    const porMes  = periodo === 'año' || (periodo === 'custom' && spanDias > 90);
    const grupos: Record<string, { total: number; rechazos: number }> = {};
    for (const ing of ingresosFiltrados) {
      const key = porMes ? ing.fechaHora.slice(0, 7) : ing.fechaHora.slice(0, 10);
      if (!grupos[key]) grupos[key] = { total: 0, rechazos: 0 };
      grupos[key].total++;
      if (ing.actaTipo === 'rechazo' || ing.actaTipo === 'decomiso') grupos[key].rechazos++;
    }
    return Object.entries(grupos).sort().map(([k, v]) => ({
      label: porMes ? k.slice(5) : k.slice(8), ...v,
    }));
  }, [ingresosFiltrados, periodo, desde, hasta]);

  const toggleTipo = (t: string) =>
    setTipoFiltro(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  const toggleProd = (p: string) =>
    setProdFiltro(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p]);

  const TIPOS_ACTA = ['inspeccion', 'rechazo', 'decomiso', 'infraccion', 'constatacion'];
  const TIPOS_PROD = [...new Set(ingresos.map(i => i.tipoProducto).filter(Boolean) as string[])].sort();

  const TABS: { key: Periodo; label: string }[] = [
    { key: 'semana', label: 'Esta semana' },
    { key: 'mes',    label: 'Este mes' },
    { key: 'año',    label: 'Este año' },
    { key: 'custom', label: 'Personalizado' },
  ];

  const labelExport: Record<Periodo, string> = {
    semana: 'semana-actual', mes: 'mes-actual', año: 'anio-actual',
    custom: `${customDesde}_${customHasta}`,
  };

  const destinosTop = Object.entries(stats.byDestino)
    .sort((a, b) => b[1] - a[1]).slice(0, 8);

  const procedenciasTop = Object.entries(stats.byProcedencia)
    .sort((a, b) => b[1] - a[1]).slice(0, 8);

  const barrerasOrdenadas = Object.entries(stats.byBarrera)
    .sort((a, b) => b[1] - a[1]);

  const total = ingresosFiltrados.length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-gray-400 text-sm">
        Cargando datos de entrada…
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-red-700 text-sm text-center">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-5 text-sm max-w-5xl">

      {/* ── Selector de período ── */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
        <div className="flex flex-wrap gap-2 mb-3">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setPeriodo(t.key)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
                periodo === t.key
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-500 border-gray-200 hover:border-blue-300'
              }`}>
              {t.label}
            </button>
          ))}
        </div>
        {periodo === 'custom' ? (
          <div className="flex flex-wrap gap-3 items-end pt-2 border-t border-gray-100">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Desde</label>
              <input type="date" value={customDesde} onChange={e => setCustomDesde(e.target.value)}
                className="border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Hasta</label>
              <input type="date" value={customHasta} onChange={e => setCustomHasta(e.target.value)}
                className="border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
          </div>
        ) : (
          <p className="text-xs text-gray-400">{desde} → {hasta}</p>
        )}
      </div>

      {/* ── Filtros ── */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
        {/* Tipo de acta */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Tipo de acta</p>
            {tipoFiltro.length > 0 && (
              <button onClick={() => setTipoFiltro([])} className="text-xs text-blue-500 hover:text-blue-700 underline">
                Limpiar
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {TIPOS_ACTA.map(t => (
              <button key={t} onClick={() => toggleTipo(t)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                  tipoFiltro.includes(t)
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
                }`}>
                {TIPO_LABEL[t]}
              </button>
            ))}
          </div>
        </div>

        {/* Tipo de producto */}
        {TIPOS_PROD.length > 0 && (
          <div className="pt-3 border-t border-gray-100">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Tipo de producto</p>
              {prodFiltro.length > 0 && (
                <button onClick={() => setProdFiltro([])} className="text-xs text-blue-500 hover:text-blue-700 underline">
                  Limpiar
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {TIPOS_PROD.map(p => (
                <button key={p} onClick={() => toggleProd(p)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                    prodFiltro.includes(p)
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
                  }`}>
                  {PROD_LABEL[p] || p}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Sin datos ── */}
      {total === 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center shadow-sm">
          <p className="text-gray-400 font-semibold text-base mb-1">Sin actas para este período</p>
          <p className="text-gray-400 text-xs">Probá con otro rango de fechas.</p>
        </div>
      )}

      {total > 0 && (
        <>
          {/* ── Banner filtro activo ── */}
          {(tipoFiltro.length > 0 || prodFiltro.length > 0) && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs text-blue-700 font-semibold">
              <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
              Filtrando por:
              {tipoFiltro.length > 0 && <span>{tipoFiltro.map(t => TIPO_LABEL[t]).join(' · ')}</span>}
              {prodFiltro.length > 0 && <span className="text-blue-500">{prodFiltro.map(p => PROD_LABEL[p] || p).join(' · ')}</span>}
            </div>
          )}

          {/* ── KPIs por tipo de acta ── */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total actas',    value: total,                              numColor: 'text-gray-800' },
              { label: 'Inspecciones',   value: stats.byTipo['inspeccion']  ?? 0,  numColor: 'text-blue-700' },
              { label: 'Rechazos',       value: stats.byTipo['rechazo']     ?? 0,  numColor: 'text-red-600' },
              { label: 'Decomisos',      value: stats.byTipo['decomiso']    ?? 0,  numColor: 'text-orange-600' },
              { label: 'Infracciones',   value: stats.byTipo['infraccion']  ?? 0,  numColor: 'text-yellow-700' },
              { label: 'Constataciones', value: stats.byTipo['constatacion'] ?? 0, numColor: 'text-gray-500' },
            ].map(kpi => (
              <div key={kpi.label} className="rounded-xl border border-gray-200 bg-white p-3">
                <p className={`text-xl font-extrabold leading-none ${kpi.numColor}`}>{kpi.value}</p>
                <p className="text-xs text-gray-500 font-medium mt-1">{kpi.label}</p>
              </div>
            ))}
          </div>

          {/* ── Totales kg + No pagos ── */}
          <div className="grid grid-cols-2 gap-3">
            {stats.totalKg > 0 && (
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-3xl font-extrabold leading-none text-gray-800">{fmtNum(stats.totalKg)}</p>
                <p className="text-xs font-medium mt-1.5 text-gray-500">
                  Kg totales inspeccionados
                  <span className="ml-2 text-gray-400 font-normal">{stats.totalKg.toLocaleString('es-AR')}</span>
                </p>
              </div>
            )}
            {stats.totalNoPago > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <div className="flex items-center gap-2 mb-1">
                  <ShieldAlert size={14} className="text-red-500" />
                  <span className="text-xs font-bold text-red-700 uppercase tracking-wide">No pagos pendientes</span>
                </div>
                <p className="text-2xl font-extrabold leading-none text-red-700">{fmtMonto(stats.montoNoPago)}</p>
                <p className="text-xs text-red-500 mt-1">{stats.totalNoPago} actas pendientes de cobro</p>
              </div>
            )}
          </div>

          {/* ── Tendencia ── */}
          {tendencia.length > 1 && (
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp size={14} className="text-blue-600" />
                  <span className="font-bold text-gray-700 text-xs uppercase tracking-wide">Tendencia</span>
                </div>
                <div className="flex gap-4 text-xs text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-2.5 rounded-sm bg-blue-500 inline-block" /> Total actas
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-2.5 rounded-sm bg-red-400 inline-block" /> Rechazos/Decomisos
                  </span>
                </div>
              </div>
              <GraficoBarras datos={tendencia} />
            </div>
          )}

          {/* ── Productos + Barreras ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            {/* Top productos */}
            {stats.productoRanking.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <Package size={14} className="text-blue-600" />
                  <span className="font-bold text-gray-700 text-xs uppercase tracking-wide">Productos más frecuentes</span>
                </div>
                <div className="space-y-3">
                  {stats.productoRanking.map(([nombre, d], idx) => {
                    const maxKg = stats.productoRanking[0]?.[1].kg ?? 1;
                    return (
                      <div key={nombre}>
                        <div className="flex justify-between items-baseline mb-0.5">
                          <span className="text-gray-800 font-medium flex items-center gap-1.5 truncate max-w-[55%]">
                            {idx === 0 && <span className="text-blue-500 font-bold text-xs">★</span>}
                            {nombre}
                          </span>
                          <span className="text-xs text-gray-400 shrink-0 ml-2">
                            {d.actas} acta{d.actas !== 1 ? 's' : ''}
                            {d.bultos > 0 && ` · ${fmtNum(d.bultos)} bultos`}
                            {d.kg > 0 && ` · ${fmtNum(d.kg)} kg`}
                          </span>
                        </div>
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${idx === 0 ? 'bg-blue-500' : 'bg-blue-300'}`}
                            style={{ width: `${maxKg > 0 ? (d.kg / maxKg) * 100 : (d.actas / (stats.productoRanking[0]?.[1].actas ?? 1)) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Actividad por barrera */}
            {barrerasOrdenadas.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <MapPin size={14} className="text-blue-600" />
                  <span className="font-bold text-gray-700 text-xs uppercase tracking-wide">Actividad por barrera</span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="text-left text-gray-500 pb-1.5 font-semibold pr-2">Barrera</th>
                      <th className="text-right text-gray-500 pb-1.5 font-semibold">Actas</th>
                      <th className="text-right text-gray-500 pb-1.5 font-semibold pl-2">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {barrerasOrdenadas.map(([bar, n]) => (
                      <tr key={bar} className="hover:bg-blue-50 transition-colors">
                        <td className="py-2 text-gray-800 pr-2">{bar}</td>
                        <td className="py-2 text-right font-bold text-blue-700">{n}</td>
                        <td className="py-2 text-right text-gray-400 pl-2">
                          {total > 0 ? Math.round((n / total) * 100) : 0}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ── Procedencia + Destinos ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            {/* Procedencias */}
            {procedenciasTop.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle size={14} className="text-blue-600" />
                  <span className="font-bold text-gray-700 text-xs uppercase tracking-wide">Principales procedencias</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {procedenciasTop.map(([proc, n], idx) => (
                    <div key={proc} className={`rounded-lg p-3 border ${
                      idx === 0 ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-gray-50 border-gray-100 text-gray-700'
                    }`}>
                      <p className="font-extrabold text-xl leading-none">{n}</p>
                      <p className="text-xs mt-0.5 truncate" title={proc}>{proc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Destinos */}
            {destinosTop.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <BarChart2 size={14} className="text-blue-600" />
                  <span className="font-bold text-gray-700 text-xs uppercase tracking-wide">Principales destinos</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {destinosTop.map(([dest, n], idx) => (
                    <div key={dest} className={`rounded-lg p-3 border ${
                      idx === 0 ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-gray-50 border-gray-100 text-gray-700'
                    }`}>
                      <p className="font-extrabold text-xl leading-none">{n}</p>
                      <p className="text-xs mt-0.5 truncate" title={dest}>{dest}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── Exportar ── */}
          <div className="flex justify-end gap-2">
            <button
              onClick={() => exportarPDF(ingresosFiltrados, desde, hasta, stats, labelExport[periodo], { tipos: tipoFiltro, productos: prodFiltro })}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
            >
              <FileText size={13} /> Exportar PDF
            </button>
            <button
              onClick={() => exportarCSV(ingresosFiltrados, labelExport[periodo])}
              className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
            >
              <Download size={13} /> Exportar CSV ({ingresosFiltrados.length} actas)
            </button>
          </div>
        </>
      )}
    </div>
  );
}
