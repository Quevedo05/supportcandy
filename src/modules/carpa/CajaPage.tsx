import { useEffect, useState } from 'react';
import { Wallet, Loader2, AlertTriangle, Lock, ArrowDownCircle } from 'lucide-react';
import { useCaja, authHeaders, type CajaCompleta } from './cajaContext';
import { usePermisosCarpa } from './permisosCarpa';
import { MEDIO_PAGO_LABEL, type MedioPago } from './carpa.types';
import { fmtFechaHora, fmtDia } from './fechas';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;
export const fmtMonto = (n: number | string) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtDif = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}$${fmtMonto(Math.abs(n))}`;   // −$100,00
const inputCls = (err?: string) => `w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 ${err ? 'border-red-400' : 'border-gray-300'}`;

async function post(ruta: string, body: unknown) {
  const r = await fetch(`${API}/carpa/cajas/${ruta}`, { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
  return { ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) };
}

// ── Abrir caja (también se muestra en Vender cuando no hay caja abierta) ──
export function AbrirCajaForm({ onAbierta }: { onAbierta?: () => void }) {
  const { recargar } = useCaja();
  const [nombre, setNombre] = useState('');
  const [base, setBase] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);

  const abrir = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!nombre.trim()) errs.nombre = 'Ingresá quién abre la caja';
    if (base.trim() === '') errs.efectivo_base = 'Ingresá el efectivo base (puede ser 0)';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setGuardando(true);
    try {
      const { ok, d } = await post('abrir', { nombre, efectivo_base: base });
      if (!ok) { setErr({ [d.campo ?? 'general']: d.error ?? 'No se pudo abrir la caja' }); await recargar(); return; }
      await recargar(); onAbierta?.();
    } finally { setGuardando(false); }
  };

  return (
    <form onSubmit={abrir} className="max-w-md mx-auto bg-white border border-gray-200 rounded-xl shadow-sm p-6" data-testid="form-abrir-caja">
      <div className="flex items-center gap-2 mb-1"><Wallet className="text-emerald-700" size={22} /><h2 className="text-lg font-semibold text-gray-900">Abrir caja</h2></div>
      <p className="text-sm text-gray-500 mb-4">No hay una caja abierta. Sin caja abierta no se puede vender.</p>
      <label className="block text-sm font-medium text-gray-700 mb-1">Quién abre la caja *</label>
      <input className={inputCls(err.nombre)} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre y apellido" autoFocus />
      {err.nombre && <p className="text-xs text-red-600 mt-1">{err.nombre}</p>}
      <label className="block text-sm font-medium text-gray-700 mb-1 mt-4">Efectivo base *</label>
      <input className={inputCls(err.efectivo_base)} value={base} onChange={e => setBase(e.target.value)} inputMode="decimal" placeholder="0" />
      {err.efectivo_base && <p className="text-xs text-red-600 mt-1">{err.efectivo_base}</p>}
      {err.general && <p className="text-sm text-red-600 mt-3">{err.general}</p>}
      <button type="submit" disabled={guardando} className="mt-5 w-full flex items-center justify-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg">
        {guardando && <Loader2 size={14} className="animate-spin" />} Abrir caja
      </button>
    </form>
  );
}

// ── Cerrar caja: se cuenta primero, sin ver el esperado ──
function CerrarCaja({ onCerrada }: { onCerrada: (c: CajaCompleta) => void }) {
  const [contado, setContado] = useState('');
  const [obs, setObs] = useState('');
  const [dif, setDif] = useState<{ esperado: number; diferencia: number } | null>(null);
  const [err, setErr] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cerrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (contado.trim() === '') { setErr('Ingresá el efectivo contado (puede ser 0)'); return; }
    setGuardando(true);
    try {
      const { ok, status, d } = await post('cerrar', { efectivo_contado: contado, observacion: obs, esperado_visto: dif?.esperado });
      if (ok) { onCerrada(d.caja); return; }
      if (status === 422 || d.codigo === 'ESPERADO_CAMBIO') {
        setDif({ esperado: d.efectivo_esperado, diferencia: d.diferencia });
        setErr(d.codigo === 'ESPERADO_CAMBIO' ? d.error : '');
        return;
      }
      setErr(d.error ?? 'No se pudo cerrar la caja');
    } finally { setGuardando(false); }
  };

  return (
    <form onSubmit={cerrar} className="bg-white border border-gray-200 rounded-xl shadow-sm p-5" data-testid="form-cerrar-caja">
      <h3 className="font-semibold text-gray-900 flex items-center gap-2 mb-1"><Lock size={16} /> Cerrar caja</h3>
      <p className="text-sm text-gray-500 mb-3">Contá el efectivo que hay en la caja e ingresalo. Después se muestra la diferencia.</p>
      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 mb-3" data-testid="aviso-conteo">Este conteo queda registrado (con tu usuario y la hora), aunque después lo corrijas.</p>
      <label className="block text-sm font-medium text-gray-700 mb-1">Efectivo contado *</label>
      <input className={inputCls()} value={contado} onChange={e => { setContado(e.target.value); setDif(null); }} inputMode="decimal" placeholder="0" disabled={guardando} />
      {dif && (
        <div className={`mt-4 rounded-lg border p-3 text-sm ${dif.diferencia === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-300'}`} data-testid="arqueo">
          <div className="flex justify-between"><span>Efectivo esperado</span><b>${fmtMonto(dif.esperado)}</b></div>
          <div className="flex justify-between"><span>Efectivo contado</span><b>${fmtMonto(contado.replace(',', '.'))}</b></div>
          <div className="flex justify-between mt-1"><span>Diferencia</span><b className={dif.diferencia < 0 ? 'text-red-600' : 'text-amber-700'}>{fmtDif(dif.diferencia)}</b></div>
          <label className="block text-sm font-medium text-gray-700 mb-1 mt-3">Observación de la diferencia *</label>
          <textarea className={inputCls()} rows={2} value={obs} onChange={e => setObs(e.target.value)} placeholder="Por qué hay diferencia" />
        </div>
      )}
      {err && <p className="text-sm text-red-600 mt-3">{err}</p>}
      <button type="submit" disabled={guardando || (dif !== null && !obs.trim())} className="mt-4 flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
        {guardando && <Loader2 size={14} className="animate-spin" />} {dif ? 'Confirmar cierre' : 'Cerrar caja'}
      </button>
    </form>
  );
}

export function ResumenCierre({ caja }: { caja: CajaCompleta }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-5 text-sm" data-testid="resumen-cierre">
      <h3 className="font-semibold text-gray-900 mb-3">Caja cerrada · {fmtFechaHora(caja.cerrada_en)}</h3>
      <table className="w-full mb-3"><tbody>
        {(Object.keys(MEDIO_PAGO_LABEL) as MedioPago[]).map(m => (
          <tr key={m} className="border-b border-gray-100"><td className="py-1">{MEDIO_PAGO_LABEL[m]} ({caja.por_medio[m]?.ventas ?? 0})</td><td className="py-1 text-right">${fmtMonto(caja.por_medio[m]?.total ?? 0)}</td></tr>
        ))}
        <tr><td className="py-1 font-medium">Total vendido</td><td className="py-1 text-right font-medium">${fmtMonto(caja.total_ventas)}</td></tr>
      </tbody></table>
      <div className="space-y-0.5">
        <div className="flex justify-between"><span>Efectivo base</span><span>${fmtMonto(caja.efectivo_base)}</span></div>
        <div className="flex justify-between"><span>Retiros</span><span>−${fmtMonto(caja.total_retiros)}</span></div>
        <div className="flex justify-between"><span>Efectivo esperado</span><b>${fmtMonto(caja.efectivo_esperado)}</b></div>
        <div className="flex justify-between"><span>Efectivo contado</span><b>${fmtMonto(caja.efectivo_contado ?? 0)}</b></div>
        <div className="flex justify-between"><span>Diferencia</span><b className={(caja.diferencia ?? 0) !== 0 ? 'text-red-600' : 'text-emerald-700'}>{fmtDif(caja.diferencia ?? 0)}</b></div>
      </div>
      {caja.observacion_cierre && <p className="mt-2 text-gray-600">Observación: {caja.observacion_cierre}</p>}
    </div>
  );
}

// ── Sección "Caja": la caja actual ──
export function CajaPage() {
  const { caja, cargando, recargar } = useCaja();
  const { puede } = usePermisosCarpa();
  const [cerrada, setCerrada] = useState<CajaCompleta | null>(null);
  const [monto, setMonto] = useState(''); const [motivo, setMotivo] = useState('');
  const [errRetiro, setErrRetiro] = useState(''); const [guardando, setGuardando] = useState(false);
  // Al entrar se vuelve a leer la caja: las ventas hechas desde que se abrió no estaban en lo guardado
  useEffect(() => { recargar(); }, [recargar]);

  if (cargando) return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-emerald-600" size={32} /></div>;
  if (cerrada) return <div className="max-w-md mx-auto"><ResumenCierre caja={cerrada} /><button onClick={() => setCerrada(null)} className="mt-4 text-sm text-emerald-700 hover:underline">Volver</button></div>;
  if (!caja) return <AbrirCajaForm />;

  const retirar = async (e: React.FormEvent) => {
    e.preventDefault(); setErrRetiro('');
    if (!monto.trim() || !motivo.trim()) { setErrRetiro('Ingresá el monto y el motivo'); return; }
    setGuardando(true);
    try {
      const { ok, d } = await post('retiro', { monto, motivo });
      if (!ok) { setErrRetiro(d.error ?? 'No se pudo registrar el retiro'); return; }
      setMonto(''); setMotivo(''); await recargar();
    } finally { setGuardando(false); }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {caja.de_dia_anterior && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex gap-2" data-testid="aviso-caja-vieja">
          <AlertTriangle size={18} className="shrink-0" /> La caja del {fmtDia(caja.dia)} sigue abierta. Cerrala para empezar una nueva.
        </div>
      )}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-5">
        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2 mb-2"><Wallet className="text-emerald-700" size={20} /> Caja abierta</h2>
        <p className="text-sm text-gray-600">Abrió <b>{caja.nombre_apertura}</b> el {fmtFechaHora(caja.abierta_en)} · efectivo base <b>${fmtMonto(caja.efectivo_base)}</b></p>
        <p className="text-sm text-gray-600">Ventas en esta caja: <b>{caja.cantidad_ventas ?? 0}</b></p>
        {puede('cajas_ver_todas') && caja.efectivo_esperado !== undefined && <p className="text-sm text-gray-600">Efectivo esperado: <b>${fmtMonto(caja.efectivo_esperado)}</b></p>}
        {(caja.retiros?.length ?? 0) > 0 && (
          <ul className="mt-3 text-sm text-gray-600 list-disc pl-5">
            {caja.retiros!.map(r => <li key={r.id}>Retiro ${fmtMonto(r.monto)} · {r.motivo} · {fmtFechaHora(r.fecha)}</li>)}
          </ul>
        )}
      </div>

      <form onSubmit={retirar} className="bg-white border border-gray-200 rounded-xl shadow-sm p-5" data-testid="form-retiro">
        <h3 className="font-semibold text-gray-900 flex items-center gap-2 mb-1"><ArrowDownCircle size={16} /> Retiro de efectivo <span className="text-xs font-normal text-gray-400">(opcional)</span></h3>
        <div className="grid grid-cols-3 gap-3 mt-2">
          <input className={inputCls()} value={monto} onChange={e => setMonto(e.target.value)} placeholder="Monto" inputMode="decimal" />
          <input className={`${inputCls()} col-span-2`} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Motivo *" />
        </div>
        {errRetiro && <p className="text-sm text-red-600 mt-2">{errRetiro}</p>}
        <button type="submit" disabled={guardando} className="mt-3 px-4 py-2 border border-gray-300 hover:bg-gray-50 disabled:opacity-60 text-sm rounded-lg">Registrar retiro</button>
      </form>

      <CerrarCaja onCerrada={async c => { setCerrada(c); await recargar(); }} />
    </div>
  );
}
