import { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Upload, Package, RotateCcw, AlertTriangle, Trash2, ChevronDown, X, Loader2, Search, Download, Pencil } from 'lucide-react';
import { usePermisosCarpa } from './permisosCarpa';
import { useCaja } from './cajaContext';
import type { CarpaEvento, CarpaProducto, CarpaMovimiento, TipoMovimiento } from './carpa.types';
import { TIPO_LABEL } from './carpa.types';
import { fmtDia, fmtFechaHora } from './fechas';
import { csvRow, descargarCSV, slugArchivo } from './csv';
import { useEventos } from './useEventos';
import { SelectorEvento, AvisoCerrado } from './SelectorEvento';
import { CampoCodigoBarras, productoConCodigo } from './CampoCodigoBarras';
import { leerArchivo, leerTexto, ErrorLectura, type FilaImport, type Lectura } from './importarProductos';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;

function authHeaders() {
  const t = localStorage.getItem('sc_token');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` };
}

function fmtPrecio(n: number) {
  return Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Acepta: "8500", "8.500", "8.500,50", "8500.50"
function parsarPrecioFrontend(raw: string): number | null {
  const str = raw.trim();
  let norm: string;
  if (/,\d{1,2}$/.test(str)) {
    norm = str.replace(/\./g, '').replace(',', '.');
  } else {
    const parts = str.split('.');
    if (parts.length === 2 && parts[1].length === 3) {
      norm = str.replace(/\./g, '');
    } else {
      norm = str.replace(/,/g, '');
    }
  }
  const n = parseFloat(norm);
  return isNaN(n) || n < 0 ? null : Math.round(n * 100) / 100;
}

// ── Componentes auxiliares ────────────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

function LabelInput({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}

function inputCls(err?: string) {
  return `w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 ${err ? 'border-red-400' : 'border-gray-300'}`;
}

function BtnPrimary({ children, loading, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className="flex items-center justify-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition"
    >
      {loading && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

// ── Crear Evento ──────────────────────────────────────────────────────────────
function CrearEventoForm({ onCreado }: { onCreado: (ev: CarpaEvento) => void }) {
  const [form, setForm] = useState({ nombre: '', lugar: '', fecha_inicio: '', fecha_fin: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.nombre.trim()) errs.nombre = 'Requerido';
    if (!form.fecha_inicio) errs.fecha_inicio = 'Requerida';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/eventos`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) { setErr({ nombre: d.error }); return; }
      onCreado(d.evento);
    } finally { setSaving(false); }
  };

  return (
    <div className="max-w-md mx-auto mt-16 bg-white rounded-xl shadow p-8">
      <div className="flex items-center gap-3 mb-6">
        <Package size={28} className="text-emerald-700" />
        <div>
          <h2 className="text-lg font-bold text-gray-900">Crear evento</h2>
          <p className="text-sm text-gray-500">No hay ningún evento activo.</p>
        </div>
      </div>
      <form onSubmit={submit}>
        <LabelInput label="Nombre *" error={err.nombre}>
          <input className={inputCls(err.nombre)} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Costa 2027" />
        </LabelInput>
        <LabelInput label="Lugar">
          <input className={inputCls()} value={form.lugar} onChange={e => setForm({ ...form, lugar: e.target.value })} placeholder="Mar del Plata" />
        </LabelInput>
        <div className="grid grid-cols-2 gap-4">
          <LabelInput label="Fecha inicio *" error={err.fecha_inicio}>
            <input type="date" className={inputCls(err.fecha_inicio)} value={form.fecha_inicio} onChange={e => setForm({ ...form, fecha_inicio: e.target.value })} />
          </LabelInput>
          <LabelInput label="Fecha fin">
            <input type="date" className={inputCls()} value={form.fecha_fin} onChange={e => setForm({ ...form, fecha_fin: e.target.value })} />
          </LabelInput>
        </div>
        <BtnPrimary type="submit" loading={saving} className="w-full mt-2">Crear evento</BtnPrimary>
      </form>
    </div>
  );
}

// ── Editar evento (admin) ─────────────────────────────────────────────────────
function ModalEditarEvento({ evento, onGuardado, onClose }: { evento: CarpaEvento; onGuardado: () => void; onClose: () => void }) {
  const [form, setForm] = useState({
    nombre: evento.nombre,
    lugar: evento.lugar ?? '',
    fecha_inicio: evento.fecha_inicio.slice(0, 10),
    fecha_fin: evento.fecha_fin ? evento.fecha_fin.slice(0, 10) : '',
  });
  const [err, setErr] = useState<Record<string, string>>({});
  const [errGeneral, setErrGeneral] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.nombre.trim()) errs.nombre = 'Requerido';
    if (!form.fecha_inicio) errs.fecha_inicio = 'Requerida';
    if (form.fecha_fin && form.fecha_inicio && form.fecha_fin < form.fecha_inicio) errs.fecha_fin = 'No puede ser anterior al inicio';
    setErr(errs); setErrGeneral('');
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/eventos/${evento.id}`, {
        method: 'PATCH', headers: authHeaders(),
        body: JSON.stringify({ nombre: form.nombre, lugar: form.lugar, fecha_inicio: form.fecha_inicio, fecha_fin: form.fecha_fin || null }),
      });
      const d = await r.json();
      if (!r.ok) { setErrGeneral(d.error ?? 'No se pudo guardar el evento.'); return; }
      onGuardado();
    } finally { setSaving(false); }
  };

  return (
    <Modal title="Editar evento" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <LabelInput label="Nombre *" error={err.nombre}>
          <input className={inputCls(err.nombre)} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
        </LabelInput>
        <LabelInput label="Lugar">
          <input className={inputCls()} value={form.lugar} onChange={e => setForm({ ...form, lugar: e.target.value })} />
        </LabelInput>
        <div className="grid grid-cols-2 gap-4">
          <LabelInput label="Fecha inicio *" error={err.fecha_inicio}>
            <input type="date" className={inputCls(err.fecha_inicio)} value={form.fecha_inicio} onChange={e => setForm({ ...form, fecha_inicio: e.target.value })} />
          </LabelInput>
          <LabelInput label="Fecha fin" error={err.fecha_fin}>
            <input type="date" className={inputCls(err.fecha_fin)} value={form.fecha_fin} min={form.fecha_inicio || undefined} onChange={e => setForm({ ...form, fecha_fin: e.target.value })} />
          </LabelInput>
        </div>
        <p className="text-xs text-gray-500 mb-3">El evento empieza a las 00:00 y termina a las 23:59 (hora de Argentina). No se puede dejar ventas ya registradas fuera de estas fechas.</p>
        {errGeneral && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{errGeneral}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
          <BtnPrimary type="submit" loading={saving}>Guardar</BtnPrimary>
        </div>
      </form>
    </Modal>
  );
}

// ── Modal Nuevo Producto ──────────────────────────────────────────────────────
function ModalNuevoProducto({ productos, onGuardado, onClose }: { productos: CarpaProducto[]; onGuardado: () => void; onClose: () => void }) {
  const [form, setForm] = useState({ codigo_barras: '', nombre: '', categoria: '', unidad: 'unidad', precio: '', stock_minimo: '0', cantidad_inicial: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const nombreRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const dupCodigo = productoConCodigo(productos, form.codigo_barras);
    if (dupCodigo) errs.codigo_barras = `Ese código ya es del producto "${dupCodigo.nombre}".`;
    if (!form.nombre.trim()) errs.nombre = 'Requerido';
    if (parsarPrecioFrontend(form.precio) === null) errs.precio = 'Precio inválido';
    if (form.cantidad_inicial.trim() !== '' && !/^\d+$/.test(form.cantidad_inicial.trim())) errs.cantidad_inicial = 'Debe ser un número entero de 0 o más';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/productos`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ ...form, codigo_barras: form.codigo_barras.trim() || null }),
      });
      const d = await r.json().catch(() => ({} as { error?: string; codigo?: string; campo?: string }));
      if (!r.ok) {
        if (d.codigo === 'CODIGO_DUPLICADO' || d.campo === 'codigo_barras') setErr({ codigo_barras: d.error ?? 'Código inválido.' });
        else setErr(r.status === 409 ? { nombre: d.error ?? 'Ya existe.' } : { general: d.error ?? `Error ${r.status}` });
        return;
      }
      onGuardado();
    } catch { setErr({ general: 'Error de conexión. Intentá de nuevo.' }); }
    finally { setSaving(false); }
  };

  return (
    <Modal title="Nuevo producto" onClose={onClose}>
      <form onSubmit={submit}>
        <LabelInput label="Código de barras" error={undefined}>
          <CampoCodigoBarras value={form.codigo_barras} onChange={v => setForm({ ...form, codigo_barras: v })} productos={productos}
            siguienteRef={nombreRef} autoFocus error={err.codigo_barras} />
        </LabelInput>
        <LabelInput label="Nombre *" error={err.nombre}>
          <input ref={nombreRef} className={inputCls(err.nombre)} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
        </LabelInput>
        <LabelInput label="Categoría">
          <input className={inputCls()} value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} />
        </LabelInput>
        <div className="grid grid-cols-2 gap-4">
          <LabelInput label="Unidad">
            <input className={inputCls()} value={form.unidad} onChange={e => setForm({ ...form, unidad: e.target.value })} />
          </LabelInput>
          <LabelInput label="Avisar cuando queden">
            <input type="number" min="0" className={inputCls()} value={form.stock_minimo} onChange={e => setForm({ ...form, stock_minimo: e.target.value })} />
          </LabelInput>
        </div>
        <LabelInput label="Cantidad que llevan ahora" error={err.cantidad_inicial}>
          <input type="number" min="0" step="1" className={inputCls(err.cantidad_inicial)} value={form.cantidad_inicial} placeholder="0" onChange={e => setForm({ ...form, cantidad_inicial: e.target.value })} />
          <p className="text-xs text-gray-500 mt-1">Se registra como carga inicial del evento activo, junto con el producto.</p>
        </LabelInput>
        <LabelInput label="Precio *" error={err.precio}>
          <input className={inputCls(err.precio)} value={form.precio} onChange={e => setForm({ ...form, precio: e.target.value })} placeholder="8500 / 8.500 / 8.500,50" />
        </LabelInput>
        {err.general && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{err.general}</p>}
        <div className="flex gap-2 justify-end pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
          <BtnPrimary type="submit" loading={saving}>Guardar</BtnPrimary>
        </div>
      </form>
    </Modal>
  );
}

// ── Modal Editar producto ─────────────────────────────────────────────────────
function ModalEditarProducto({ producto, productos, onGuardado, onClose }: { producto: CarpaProducto; productos: CarpaProducto[]; onGuardado: () => void; onClose: () => void }) {
  const [form, setForm] = useState({
    codigo_barras: producto.codigo_barras ?? '', nombre: producto.nombre, categoria: producto.categoria ?? '',
    unidad: producto.unidad, precio: Number(producto.precio).toFixed(2), stock_minimo: String(producto.stock_minimo),
  });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const nombreRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const dupCodigo = productoConCodigo(productos, form.codigo_barras, producto.id);
    if (dupCodigo) errs.codigo_barras = `Ese código ya es del producto "${dupCodigo.nombre}".`;
    if (!form.nombre.trim()) errs.nombre = 'Requerido';
    if (parsarPrecioFrontend(form.precio) === null) errs.precio = 'Precio inválido';
    if (!/^\d+$/.test(form.stock_minimo.trim())) errs.stock_minimo = 'Debe ser un número entero de 0 o más';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/productos/${producto.id}`, {
        method: 'PATCH', headers: authHeaders(),
        body: JSON.stringify({ ...form, codigo_barras: form.codigo_barras.trim() || null }),
      });
      const d = await r.json().catch(() => ({} as { error?: string; codigo?: string; campo?: string }));
      if (!r.ok) {
        if (d.codigo === 'CODIGO_DUPLICADO' || d.campo === 'codigo_barras') setErr({ codigo_barras: d.error ?? 'Código inválido.' });
        else setErr(r.status === 409 ? { nombre: d.error ?? 'Ya existe.' } : { general: d.error ?? `Error ${r.status}` });
        return;
      }
      onGuardado();
    } catch { setErr({ general: 'Error de conexión. Intentá de nuevo.' }); }
    finally { setSaving(false); }
  };

  return (
    <Modal title="Editar producto" onClose={onClose}>
      <form onSubmit={submit}>
        <LabelInput label="Código de barras">
          <CampoCodigoBarras value={form.codigo_barras} onChange={v => setForm({ ...form, codigo_barras: v })} productos={productos}
            exceptId={producto.id} siguienteRef={nombreRef} autoFocus error={err.codigo_barras} />
        </LabelInput>
        <LabelInput label="Nombre *" error={err.nombre}>
          <input ref={nombreRef} className={inputCls(err.nombre)} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
        </LabelInput>
        <LabelInput label="Categoría">
          <input className={inputCls()} value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} />
        </LabelInput>
        <div className="grid grid-cols-2 gap-4">
          <LabelInput label="Unidad">
            <input className={inputCls()} value={form.unidad} onChange={e => setForm({ ...form, unidad: e.target.value })} />
          </LabelInput>
          <LabelInput label="Avisar cuando queden" error={err.stock_minimo}>
            <input type="number" min="0" className={inputCls(err.stock_minimo)} value={form.stock_minimo} onChange={e => setForm({ ...form, stock_minimo: e.target.value })} />
          </LabelInput>
        </div>
        <LabelInput label="Precio *" error={err.precio}>
          <input className={inputCls(err.precio)} value={form.precio} onChange={e => setForm({ ...form, precio: e.target.value })} />
        </LabelInput>
        {err.general && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{err.general}</p>}
        <div className="flex gap-2 justify-end pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
          <BtnPrimary type="submit" loading={saving}>Guardar</BtnPrimary>
        </div>
      </form>
    </Modal>
  );
}

// ── Modal Importar productos (.xlsx / .csv / pegado) ──────────────────────────
interface FilaVista {
  fila: number; estado: 'ok' | 'existe' | 'error'; errores: string[];
  nombre: string; categoria: string | null; unidad: string; precio: number | null; cantidad: number; stock_minimo: number; codigo_barras: string | null;
  existente?: { id: number; nombre: string };
}
interface Vista {
  filas: FilaVista[];
  resumen: { total: number; nuevos: number; existentes: number; conErrores: number; unidadesACargar: number };
  puedeImportar: boolean;
  evento: { id: number; nombre: string } | null;
}

function ModalImportarProductos({ onGuardado, onClose }: { onGuardado: () => void; onClose: () => void }) {
  const [texto, setTexto] = useState('');
  const [origen, setOrigen] = useState('');
  const [filas, setFilas] = useState<FilaImport[] | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [vista, setVista] = useState<Vista | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [hecho, setHecho] = useState<{ importados: number; unidades: number; omitidos: number } | null>(null);

  const reiniciar = () => { setFilas(null); setVista(null); setAvisos([]); setErr(''); };

  async function previsualizar(lectura: Lectura, desde: string) {
    setLeyendo(true); setErr(''); setVista(null);
    try {
      setFilas(lectura.filas); setAvisos(lectura.avisos); setOrigen(desde);
      const r = await fetch(`${API}/carpa/productos/importar/validar`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ productos: lectura.filas }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error ?? 'No se pudo verificar el archivo.'); return; }
      setVista(d as Vista);
    } catch { setErr('No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.'); }
    finally { setLeyendo(false); }
  }

  async function alElegirArchivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    reiniciar(); setTexto(''); setLeyendo(true);
    try { await previsualizar(await leerArchivo(file), file.name); }
    catch (ex) { setLeyendo(false); setErr(ex instanceof ErrorLectura ? ex.message : 'No se pudo leer el archivo.'); }
  }

  async function verificarTexto() {
    reiniciar();
    try { await previsualizar(leerTexto(texto), 'texto pegado'); }
    catch (ex) { setErr(ex instanceof ErrorLectura ? ex.message : 'No se pudo leer el texto.'); }
  }

  async function guardar() {
    if (!filas || !vista?.puedeImportar) return;
    setSaving(true); setErr('');
    try {
      const r = await fetch(`${API}/carpa/productos/importar`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ productos: filas }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(d.error ?? 'No se pudo importar.');
        if (Array.isArray(d.errores)) previsualizar({ filas, avisos }, origen);   // refresca la vista con los errores
        return;
      }
      setHecho({ importados: d.importados, unidades: d.unidades_cargadas, omitidos: (d.omitidos ?? []).length });
    } catch { setErr('No se pudo conectar con el servidor. No se guardó nada: revisá la conexión y probá de nuevo.'); }
    finally { setSaving(false); }
  }

  if (hecho) {
    return (
      <Modal title="Importar productos" onClose={() => { onGuardado(); }}>
        <div data-testid="importacion-lista" className="text-sm text-gray-700 space-y-1 mb-4">
          <p className="font-medium text-emerald-700">Importación lista.</p>
          <p>{hecho.importados} producto{hecho.importados === 1 ? '' : 's'} nuevo{hecho.importados === 1 ? '' : 's'}{hecho.unidades > 0 ? `, ${hecho.unidades} unidades cargadas al evento activo` : ''}.</p>
          {hecho.omitidos > 0 && <p className="text-amber-700">{hecho.omitidos} ya existían y no se modificaron.</p>}
        </div>
        <div className="flex justify-end"><button onClick={onGuardado} className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">Cerrar</button></div>
      </Modal>
    );
  }

  const r = vista?.resumen;
  return (
    <Modal title="Importar productos" onClose={onClose}>
      <p className="text-sm text-gray-500 mb-3">
        Subí un archivo <strong>.xlsx</strong> o <strong>.csv</strong>, o pegá las filas desde Excel. Solo <strong>nombre</strong> y <strong>precio</strong> son obligatorios.
        {' '}<a href="/plantilla_productos_carpa.xlsx" download="plantilla_productos_carpa.xlsx" data-testid="descargar-plantilla" className="text-emerald-700 underline">Descargar plantilla</a>
      </p>
      <label className="flex items-center gap-2 px-3 py-2 mb-3 border border-dashed border-gray-300 rounded-lg text-sm text-gray-600 cursor-pointer hover:bg-gray-50">
        <Upload size={15} /> Elegir archivo (.xlsx o .csv, hasta 5 MB y 2000 filas)
        <input data-testid="archivo-importar" type="file" accept=".xlsx,.csv,.txt,.tsv" className="hidden" onChange={alElegirArchivo} />
      </label>
      <textarea
        data-testid="texto-importar"
        className="w-full border border-gray-300 rounded-lg p-3 text-sm font-mono h-28 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        placeholder={"O pegá acá desde Excel (con la fila de encabezados):\nNombre\tCategoría\tUnidad\tPrecio\tCantidad que llevan\tAvisar cuando queden\tCódigo de barras"}
        value={texto}
        onChange={e => { setTexto(e.target.value); reiniciar(); }}
      />
      <div className="flex gap-2 my-3 items-center">
        <button data-testid="verificar-importar" onClick={verificarTexto} disabled={!texto.trim() || leyendo} className="px-4 py-2 text-sm border border-emerald-600 text-emerald-700 rounded-lg hover:bg-emerald-50 disabled:opacity-50">
          Verificar texto pegado
        </button>
        {leyendo && <Loader2 size={16} className="animate-spin text-gray-400" />}
      </div>

      {err && <p data-testid="error-importar" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{err}</p>}
      {avisos.map((a, i) => <p key={i} className="text-xs text-amber-700 mb-1">{a}</p>)}

      {vista && r && (
        <>
          <p data-testid="resumen-importar" className="text-sm text-gray-700 mb-2">
            <strong>{origen}</strong>: {r.total} filas · <span className="text-emerald-700">{r.nuevos} nuevas</span>
            {r.existentes > 0 && <> · <span className="text-amber-700">{r.existentes} ya existen (se omiten)</span></>}
            {r.conErrores > 0 && <> · <span className="text-red-600">{r.conErrores} con errores</span></>}
            {r.unidadesACargar > 0 && vista.evento && <> · se cargan {r.unidadesACargar} unidades en “{vista.evento.nombre}”</>}
          </p>
          {r.conErrores > 0 && <p className="text-xs text-red-600 mb-2">Corregí el archivo y volvé a subirlo: si hay errores no se guarda nada.</p>}
          <div className="border rounded-lg overflow-auto max-h-64 mb-3">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 sticky top-0">
                <tr>{['Fila', 'Nombre', 'Precio', 'Cant.', 'Código', 'Estado'].map(h => <th key={h} className="px-2 py-2 text-left font-medium text-gray-600">{h}</th>)}</tr>
              </thead>
              <tbody>
                {vista.filas.map(f => (
                  <tr key={f.fila} data-testid={`fila-importar-${f.fila}`} data-estado={f.estado} className={f.estado === 'error' ? 'bg-red-50' : f.estado === 'existe' ? 'bg-amber-50' : 'bg-white'}>
                    <td className="px-2 py-1.5 text-gray-400">{f.fila}</td>
                    <td className="px-2 py-1.5">{f.nombre || <span className="text-gray-400 italic">vacío</span>}</td>
                    <td className="px-2 py-1.5">{f.precio !== null ? `$${fmtPrecio(f.precio)}` : '—'}</td>
                    <td className="px-2 py-1.5">{f.cantidad || ''}</td>
                    <td className="px-2 py-1.5 font-mono">{f.codigo_barras ?? ''}</td>
                    <td className="px-2 py-1.5">
                      {f.estado === 'ok' && <span className="text-emerald-700">Nuevo</span>}
                      {f.estado === 'existe' && <span className="text-amber-700">Ya existe: no se modifica</span>}
                      {f.estado === 'error' && <span className="text-red-600">{f.errores.join(' ')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.nuevos === 0 && r.conErrores === 0 && <p className="text-sm text-amber-700 mb-2">No hay productos nuevos para importar.</p>}
        </>
      )}

      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <BtnPrimary data-testid="confirmar-importar" onClick={guardar} loading={saving} disabled={!vista?.puedeImportar}>
          {vista ? (vista.puedeImportar ? `Importar ${vista.resumen.nuevos} producto${vista.resumen.nuevos === 1 ? '' : 's'}` : 'Importar') : 'Importar'}
        </BtnPrimary>
      </div>
    </Modal>
  );
}

// ── Modal Carga inicial / Reposición ──────────────────────────────────────────
function ModalLote({
  tipo, productos, onGuardado, onClose,
}: {
  tipo: 'carga_inicial' | 'reposicion';
  productos: CarpaProducto[];
  onGuardado: () => void;
  onClose: () => void;
}) {
  const titulo = tipo === 'carga_inicial' ? 'Carga inicial' : 'Reposición';
  const [cantidades, setCantidades] = useState<Record<number, string>>({});
  const [obs, setObs] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const activos = productos.filter(p => p.activo);

  const guardar = async () => {
    setErr('');
    const items = activos
      .filter(p => cantidades[p.id] && parseInt(cantidades[p.id]) > 0)
      .map(p => ({ producto_id: p.id, cantidad: cantidades[p.id] }));
    if (!items.length) { setErr('Ingresá al menos una cantidad.'); return; }
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/movimientos/lote`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ tipo, items, observacion: obs }),
      });
      const d = await r.json();
      if (!r.ok) { setErr(d.error); return; }
      onGuardado();
    } finally { setSaving(false); }
  };

  return (
    <Modal title={titulo} onClose={onClose}>
      {tipo === 'reposicion' && (
        <div className="mb-3">
          <label className="block text-sm font-medium text-gray-700 mb-1">Observación (opcional)</label>
          <input className={inputCls()} value={obs} onChange={e => setObs(e.target.value)} placeholder="Ej: compra del 10/01" />
        </div>
      )}
      <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
        {activos.map(p => {
          const val = cantidades[p.id] ?? '';
          const nueva = tipo === 'reposicion' && val ? p.stock_actual + parseInt(val) : null;
          return (
            <div key={p.id} className="flex items-center gap-3 py-1 border-b border-gray-100">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{p.nombre}</p>
                {tipo === 'reposicion' && (
                  <p className="text-xs text-gray-400">
                    Stock: {p.stock_actual}{nueva !== null && val ? ` → ${nueva}` : ''}
                  </p>
                )}
              </div>
              <input
                type="number" min="1"
                className="w-24 px-2 py-1.5 border border-gray-300 rounded text-sm text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="cant."
                value={val}
                onChange={e => setCantidades({ ...cantidades, [p.id]: e.target.value })}
              />
            </div>
          );
        })}
      </div>
      {err && <p className="text-sm text-red-600 mt-3">{err}</p>}
      <div className="flex gap-2 justify-end mt-4">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <BtnPrimary onClick={guardar} loading={saving}>Guardar</BtnPrimary>
      </div>
    </Modal>
  );
}

// ── Modal Merma / Ajuste ──────────────────────────────────────────────────────
function ModalMermaAjuste({
  producto, onGuardado, onClose,
}: {
  producto: CarpaProducto;
  onGuardado: () => void;
  onClose: () => void;
}) {
  const { puede } = usePermisosCarpa();
  const [form, setForm] = useState({ tipo: 'merma' as 'merma' | 'ajuste', cantidad: '', signo: '+', observacion: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.cantidad || parseInt(form.cantidad) <= 0) errs.cantidad = 'Ingresá una cantidad positiva';
    if (!form.observacion.trim()) errs.observacion = 'La observación es obligatoria';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/movimientos`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({
          producto_id: producto.id,
          tipo: form.tipo,
          cantidad: form.cantidad,
          signo: form.signo,
          observacion: form.observacion,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setErr({ observacion: d.error }); return; }
      onGuardado();
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`${puede('mov_ajuste') ? 'Merma / Ajuste' : 'Merma'} — ${producto.nombre}`} onClose={onClose}>
      <p className="text-sm text-gray-500 mb-4">Stock actual: <strong>{producto.stock_actual}</strong></p>
      <form onSubmit={submit}>
        <LabelInput label="Tipo">
          <select className={inputCls()} value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value as 'merma' | 'ajuste' })}>
            <option value="merma">Merma (resta)</option>
            {puede('mov_ajuste') && <option value="ajuste">Ajuste (sumar o restar)</option>}
          </select>
        </LabelInput>
        <div className={`grid gap-4 ${form.tipo === 'ajuste' ? 'grid-cols-2' : ''}`}>
          {form.tipo === 'ajuste' && (
            <LabelInput label="Signo">
              <select className={inputCls()} value={form.signo} onChange={e => setForm({ ...form, signo: e.target.value })}>
                <option value="+">+ Suma</option>
                <option value="-">− Resta</option>
              </select>
            </LabelInput>
          )}
          <LabelInput label="Cantidad *" error={err.cantidad}>
            <input type="number" min="1" className={inputCls(err.cantidad)} value={form.cantidad} onChange={e => setForm({ ...form, cantidad: e.target.value })} autoFocus />
          </LabelInput>
        </div>
        <LabelInput label="Observación *" error={err.observacion}>
          <input className={inputCls(err.observacion)} value={form.observacion} onChange={e => setForm({ ...form, observacion: e.target.value })} placeholder="Motivo del ajuste" />
        </LabelInput>
        <div className="flex gap-2 justify-end pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
          <BtnPrimary type="submit" loading={saving}>Registrar</BtnPrimary>
        </div>
      </form>
    </Modal>
  );
}

// ── Modal Anular movimiento ───────────────────────────────────────────────────
function ModalAnular({ movId, onAnulado, onClose }: { movId: number; onAnulado: () => void; onClose: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const anular = async () => {
    if (!motivo.trim()) { setErr('El motivo es obligatorio.'); return; }
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/movimientos/${movId}/anular`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ motivo }),
      });
      const d = await r.json();
      if (!r.ok) { setErr(d.error); return; }
      onAnulado();
    } finally { setSaving(false); }
  };

  return (
    <Modal title="Anular movimiento" onClose={onClose}>
      <p className="text-sm text-gray-600 mb-4">Esta acción no se puede deshacer. El stock se revertirá.</p>
      <LabelInput label="Motivo *" error={err}>
        <input className={inputCls(err)} value={motivo} onChange={e => { setMotivo(e.target.value); setErr(''); }} autoFocus />
      </LabelInput>
      <div className="flex gap-2 justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button onClick={anular} disabled={saving} className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg">
          {saving && <Loader2 size={14} className="animate-spin" />} Anular
        </button>
      </div>
    </Modal>
  );
}

// ── Historial ─────────────────────────────────────────────────────────────────
type FiltrosHist = { evento_id: string; producto_id: string; tipo: string; fecha_desde: string; fecha_hasta: string; page: number };
const qsHist = (f: FiltrosHist) => {
  const q = new URLSearchParams();
  q.set('evento_id', f.evento_id);
  if (f.producto_id) q.set('producto_id', f.producto_id);
  if (f.tipo) q.set('tipo', f.tipo);
  if (f.fecha_desde) q.set('fecha_desde', f.fecha_desde);
  if (f.fecha_hasta) q.set('fecha_hasta', f.fecha_hasta);
  return q;
};

function Historial({ productos }: { productos: CarpaProducto[] }) {
  const { puede } = usePermisosCarpa();
  const { eventos, porDefecto } = useEventos();
  const [movs, setMovs] = useState<CarpaMovimiento[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [errorHist, setErrorHist] = useState('');
  const [filtros, setFiltros] = useState<FiltrosHist>({ evento_id: '', producto_id: '', tipo: '', fecha_desde: '', fecha_hasta: '', page: 1 });
  // Filtros de los datos que se están mostrando (para exportar exactamente eso)
  const [mostrado, setMostrado] = useState<{ filtros: FiltrosHist; evento: CarpaEvento } | null>(null);
  const [anularId, setAnularId] = useState<number | null>(null);
  const pedido = useRef(0);   // las respuestas de consultas viejas se descartan

  // Evento por defecto: el activo (o el más reciente si no hay activo)
  useEffect(() => {
    if (!filtros.evento_id && porDefecto) setFiltros(f => ({ ...f, evento_id: String(porDefecto.id), page: 1 }));
  }, [porDefecto, filtros.evento_id]);

  const cargar = useCallback(async () => {
    if (!filtros.evento_id) return;
    const n = ++pedido.current;
    const usados = filtros;
    setLoading(true);
    setErrorHist('');
    try {
      const q = qsHist(usados);
      q.set('page', String(usados.page));
      const r = await fetch(`${API}/carpa/movimientos?${q}`, { headers: authHeaders() });
      const d = await r.json();
      if (n !== pedido.current) return;
      if (!r.ok) { setMovs([]); setTotal(0); setMostrado(null); setErrorHist(d.error ?? 'Error al cargar.'); return; }
      setMovs(d.movimientos ?? []);
      setTotal(d.total ?? 0);
      setMostrado(d.evento ? { filtros: usados, evento: d.evento } : null);
    } catch {
      if (n === pedido.current) setErrorHist('Error de conexión.');
    } finally { if (n === pedido.current) setLoading(false); }
  }, [filtros]);

  useEffect(() => { cargar(); }, [cargar]);

  const eventoSel = eventos?.find(e => String(e.id) === filtros.evento_id) ?? null;
  const cerrado = eventoSel !== null && Number(eventoSel.activo) !== 1;

  async function exportarCSV() {
    if (!mostrado || loading) return;
    const { filtros: f, evento } = mostrado;
    setExportando(true);
    setErrorHist('');
    try {
      const todos: CarpaMovimiento[] = [];
      for (let page = 1; page <= 200; page++) {
        const q = qsHist(f);
        q.set('page', String(page)); q.set('limit', '500');
        const r = await fetch(`${API}/carpa/movimientos?${q}`, { headers: authHeaders() });
        const d = await r.json();
        if (!r.ok) { setErrorHist(d.error ?? 'No se pudo exportar.'); return; }
        todos.push(...(d.movimientos ?? []));
        if (todos.length >= (d.total ?? 0) || !(d.movimientos ?? []).length) break;
      }
      const lines: string[] = [];
      lines.push(csvRow(['Carpa — Historial de movimientos']));
      lines.push(csvRow(['Evento', evento.nombre, Number(evento.activo) === 1 ? 'activo' : 'cerrado']));
      lines.push(csvRow(['Filtros',
        f.producto_id ? `Producto: ${productos.find(p => String(p.id) === f.producto_id)?.nombre ?? f.producto_id}` : 'Todos los productos',
        f.tipo ? `Tipo: ${TIPO_LABEL[f.tipo as TipoMovimiento] ?? f.tipo}` : 'Todos los tipos',
        `Desde: ${f.fecha_desde || '(inicio)'}`, `Hasta: ${f.fecha_hasta || '(fin)'}`]));
      lines.push('');
      lines.push(csvRow(['Fecha', 'Producto', 'Tipo', 'Cantidad', 'Observación', 'Anulado']));
      for (const m of todos) {
        lines.push(csvRow([fmtFechaHora(m.fecha), m.producto_nombre, TIPO_LABEL[m.tipo] ?? m.tipo, Number(m.cantidad), m.observacion ?? '', m.anulado ? 'Sí' : 'No']));
      }
      descargarCSV(`carpa_historial_${slugArchivo(evento.nombre)}.csv`, lines);
    } catch { setErrorHist('Error de conexión.'); }
    finally { setExportando(false); }
  }

  const setF = (k: string, v: string) => setFiltros(f => ({ ...f, [k]: v, page: 1 }));

  const TIPO_COLOR: Partial<Record<TipoMovimiento, string>> = {
    carga_inicial: 'bg-blue-100 text-blue-700',
    reposicion: 'bg-indigo-100 text-indigo-700',
    venta: 'bg-emerald-100 text-emerald-700',
    merma: 'bg-orange-100 text-orange-700',
    ajuste: 'bg-purple-100 text-purple-700',
  };

  return (
    <div>
      {cerrado && eventoSel && <AvisoCerrado nombre={eventoSel.nombre} />}
      {errorHist && <p className="text-sm text-red-600 mb-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errorHist}</p>}
      {/* Filtros */}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        {puede('ver_otros_eventos') && eventos && eventos.length > 0 && (
          <SelectorEvento
            eventos={eventos}
            value={filtros.evento_id ? Number(filtros.evento_id) : null}
            onChange={id => setFiltros(f => ({ ...f, evento_id: String(id), page: 1 }))}
          />
        )}
        <select className="px-3 py-2 border border-gray-300 rounded-lg text-sm" value={filtros.producto_id} onChange={e => setF('producto_id', e.target.value)}>
          <option value="">Todos los productos</option>
          {productos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <select className="px-3 py-2 border border-gray-300 rounded-lg text-sm" value={filtros.tipo} onChange={e => setF('tipo', e.target.value)}>
          <option value="">Todos los tipos</option>
          {(Object.entries(TIPO_LABEL) as [TipoMovimiento, string][]).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        {puede('ver_otras_fechas') && (<>
          <input type="date" className="px-3 py-2 border border-gray-300 rounded-lg text-sm" value={filtros.fecha_desde} onChange={e => setF('fecha_desde', e.target.value)} />
          <span className="self-center text-gray-400 text-sm">hasta</span>
          <input type="date" className="px-3 py-2 border border-gray-300 rounded-lg text-sm" value={filtros.fecha_hasta} onChange={e => setF('fecha_hasta', e.target.value)} />
        </>)}
        {puede('exportar') && (
          <button
            onClick={exportarCSV} disabled={!mostrado || loading || exportando}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 hover:bg-gray-50 disabled:opacity-50 text-sm rounded-lg transition"
          >
            {exportando ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Exportar CSV
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="animate-spin text-emerald-600" size={28} /></div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                <tr>
                  {['Fecha', 'Producto', 'Tipo', 'Cantidad', 'Observación', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {movs.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Sin movimientos</td></tr>
                ) : movs.map(m => (
                  <tr key={m.id} className={m.anulado ? 'opacity-50' : ''}>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                      <span className={m.anulado ? 'line-through' : ''}>
                        {fmtFechaHora(m.fecha)}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-800">
                      <span className={m.anulado ? 'line-through' : ''}>{m.producto_nombre}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${TIPO_COLOR[m.tipo] ?? 'bg-gray-100 text-gray-600'}`}>
                        {TIPO_LABEL[m.tipo]}
                      </span>
                    </td>
                    <td className={`px-4 py-3 font-mono font-medium ${m.cantidad > 0 ? 'text-emerald-700' : 'text-red-600'} ${m.anulado ? 'line-through' : ''}`}>
                      {m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}
                    </td>
                    <td className="px-4 py-3 text-gray-500 max-w-xs truncate">{m.observacion ?? '—'}</td>
                    <td className="px-4 py-3">
                      {puede('mov_anular') && !cerrado && !m.anulado && !m.venta_id && (
                        <button onClick={() => setAnularId(m.id)} className="text-xs text-red-500 hover:text-red-700 hover:underline">
                          Anular
                        </button>
                      )}
                      {m.anulado ? <span className="text-xs text-gray-400 italic">Anulado</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Paginación */}
          {total > 50 && (
            <div className="flex justify-between items-center mt-3 text-sm text-gray-500">
              <span>{total} movimientos</span>
              <div className="flex gap-2">
                <button disabled={filtros.page === 1} onClick={() => setFiltros(f => ({ ...f, page: f.page - 1 }))} className="px-3 py-1 border rounded disabled:opacity-40">‹ Anterior</button>
                <span className="px-3 py-1">Página {filtros.page}</span>
                <button disabled={filtros.page * 50 >= total} onClick={() => setFiltros(f => ({ ...f, page: f.page + 1 }))} className="px-3 py-1 border rounded disabled:opacity-40">Siguiente ›</button>
              </div>
            </div>
          )}
        </>
      )}

      {anularId !== null && (
        <ModalAnular movId={anularId} onAnulado={() => { setAnularId(null); cargar(); }} onClose={() => setAnularId(null)} />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// InventarioPage — componente principal
// ═══════════════════════════════════════════════════════════════════════════════
type Modal =
  | null
  | 'nuevo_producto'
  | 'importar_excel'
  | 'carga_inicial'
  | 'reposicion'
  | { tipo: 'merma_ajuste'; producto: CarpaProducto }
  | { tipo: 'editar_producto'; producto: CarpaProducto }
  | 'cerrar_evento'
  | 'editar_evento';

export function InventarioPage() {
  const { puede } = usePermisosCarpa();
  const { caja: cajaAbierta } = useCaja();
  const [errCerrarEvento, setErrCerrarEvento] = useState('');

  const [loading, setLoading] = useState(true);
  const [eventoActivo, setEventoActivo] = useState<CarpaEvento | null>(null);
  const [productos, setProductos] = useState<CarpaProducto[]>([]);
  const [modal, setModal] = useState<Modal>(null);
  const [tab, setTab] = useState<'productos' | 'historial'>('productos');
  const [busqueda, setBusqueda] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/carpa/productos`, { headers: authHeaders() });
      const d = await r.json();
      setProductos(d.productos ?? []);

      if (d.evento_id) {
        const re = await fetch(`${API}/carpa/eventos`, { headers: authHeaders() });
        const de = await re.json();
        const ev = (de.eventos as CarpaEvento[])?.find(e => e.activo === 1) ?? null;
        setEventoActivo(ev);
      } else {
        setEventoActivo(null);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const cerrarEvento = async () => {
    if (!eventoActivo) return;
    const r = await fetch(`${API}/carpa/eventos/${eventoActivo.id}`, {
      method: 'PATCH', headers: authHeaders(),
      body: JSON.stringify({ activo: false }),
    });
    if (r.ok) { setModal(null); cargar(); return; }
    // 409 CAJA_ABIERTA: el backend también lo rechaza aunque la pantalla no lo haya advertido
    const d = await r.json().catch(() => ({}));
    setErrCerrarEvento(d.error ?? 'No se pudo cerrar el evento.');
  };

  const afterModal = () => { setModal(null); cargar(); };

  if (loading) {
    return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-emerald-600" size={32} /></div>;
  }

  // Sin evento activo
  if (!eventoActivo) {
    if (puede('eventos_gestionar')) return <CrearEventoForm onCreado={() => cargar()} />;
    return (
      <div className="flex flex-col items-center justify-center py-24 text-gray-400">
        <Package size={48} className="mb-4 opacity-30" />
        <p className="text-lg font-medium">No hay evento activo</p>
        <p className="text-sm mt-1">Esperá a que el administrador cree un evento para empezar a cargar.</p>
      </div>
    );
  }

  const productosFiltrados = productos.filter(p =>
    busqueda.trim() === '' || p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase()) || (p.categoria ?? '').toLowerCase().includes(busqueda.trim().toLowerCase())
      || (p.codigo_barras ?? '').includes(busqueda.trim())
  );

  return (
    <div>
      {/* Banner evento */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3 mb-5 flex items-center justify-between">
        <div>
          <span className="text-sm font-semibold text-emerald-800">Evento activo:</span>
          <span className="text-sm text-emerald-700 ml-2">{eventoActivo.nombre}</span>
          {eventoActivo.lugar && <span className="text-sm text-emerald-600 ml-2">· {eventoActivo.lugar}</span>}
          <span className="text-xs text-emerald-600 ml-2">
            · {fmtDia(eventoActivo.fecha_inicio)}{eventoActivo.fecha_fin ? ` al ${fmtDia(eventoActivo.fecha_fin)}` : ''}
          </span>
        </div>
        {puede('eventos_gestionar') && (
          <div className="flex items-center gap-4">
            <button onClick={() => setModal('editar_evento')} className="text-xs text-emerald-700 hover:text-emerald-900 hover:underline font-medium">
              Editar evento
            </button>
          <button onClick={() => { setErrCerrarEvento(''); setModal('cerrar_evento'); }} className="text-xs text-red-600 hover:text-red-800 hover:underline font-medium">
            Cerrar evento
          </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-5 border-b border-gray-200">
        {(['productos', 'historial'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm font-medium capitalize transition ${tab === t ? 'border-b-2 border-emerald-700 text-emerald-800' : 'text-gray-500 hover:text-gray-700'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'productos' && (
        <>
          {/* Toolbar */}
          <div className="flex flex-wrap gap-2 mb-4">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 w-56"
                placeholder="Buscar por nombre, categoría o código..."
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
              />
            </div>
            <div className="flex gap-2 ml-auto flex-wrap">
              {puede('productos_crear') && (
                <button onClick={() => setModal('nuevo_producto')} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg">
                  <Plus size={15} /> Nuevo producto
                </button>
              )}
              {puede('productos_importar') && (
                <button onClick={() => setModal('importar_excel')} className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 hover:bg-gray-50 text-sm rounded-lg">
                  <Upload size={15} /> Importar productos
                </button>
              )}
              {puede('mov_carga_inicial') && (
                <button onClick={() => setModal('carga_inicial')} className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 hover:bg-gray-50 text-sm rounded-lg">
                  <Package size={15} /> Carga inicial
                </button>
              )}
              {puede('mov_reposicion') && (
                <button onClick={() => setModal('reposicion')} className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 hover:bg-gray-50 text-sm rounded-lg">
                  <RotateCcw size={15} /> Reposición
                </button>
              )}
            </div>
          </div>

          {/* Tabla */}
          <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                <tr>
                  {['Producto', 'Unidad', 'Llevado', 'Repuesto', 'Vendido', 'Merma', 'Ajustes', 'Stock', 'Precio', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-right first:text-left last:text-center font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {productosFiltrados.length === 0 && (
                  <tr><td colSpan={10} className="px-4 py-10 text-center text-gray-400">Sin productos</td></tr>
                )}
                {productosFiltrados.map(p => {
                  const stockBajo = p.stock_actual <= p.stock_minimo && p.stock_minimo > 0;
                  const sinStock = p.stock_actual <= 0;
                  return (
                    <tr key={p.id} className={`${!p.activo ? 'opacity-40' : ''} hover:bg-gray-50`}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-800">{p.nombre}</p>
                        {p.categoria && <p className="text-xs text-gray-400">{p.categoria}</p>}
                        {p.codigo_barras && <p className="text-xs text-gray-400 font-mono" data-testid="codigo-fila">{p.codigo_barras}</p>}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-500">{p.unidad}</td>
                      <td className="px-4 py-3 text-right text-gray-600">{p.llevado}</td>
                      <td className="px-4 py-3 text-right text-gray-600">{p.repuesto}</td>
                      <td className="px-4 py-3 text-right text-gray-600">{p.vendido}</td>
                      <td className="px-4 py-3 text-right text-orange-600">{p.merma > 0 ? p.merma : '—'}</td>
                      <td className="px-4 py-3 text-right text-purple-600">
                        {p.ajustes !== 0 ? (p.ajustes > 0 ? `+${p.ajustes}` : p.ajustes) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`font-bold ${sinStock ? 'text-red-600' : stockBajo ? 'text-amber-500' : 'text-gray-800'}`}>
                          {p.stock_actual}
                          {stockBajo && !sinStock && <AlertTriangle size={12} className="inline ml-1 mb-0.5" />}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">${fmtPrecio(p.precio)}</td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex gap-1 justify-center">
                          {puede('productos_editar') && (
                            <button
                              onClick={() => setModal({ tipo: 'editar_producto', producto: p })}
                              title="Editar producto"
                              className="p-1.5 text-gray-400 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          {(puede('mov_merma') || puede('mov_ajuste')) && (
                            <button
                              onClick={() => setModal({ tipo: 'merma_ajuste', producto: p })}
                              title={puede('mov_ajuste') ? 'Merma / Ajuste' : 'Merma'}
                              className="p-1.5 text-gray-400 hover:text-orange-600 hover:bg-orange-50 rounded"
                            >
                              <ChevronDown size={15} />
                            </button>
                          )}
                          {puede('productos_editar') && (p.activo ? (
                            <button
                              onClick={async () => {
                                await fetch(`${API}/carpa/productos/${p.id}`, {
                                  method: 'PATCH', headers: authHeaders(),
                                  body: JSON.stringify({ activo: false }),
                                });
                                cargar();
                              }}
                              title="Desactivar producto"
                              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded"
                            >
                              <Trash2 size={15} />
                            </button>
                          ) : (
                            <button
                              onClick={async () => {
                                await fetch(`${API}/carpa/productos/${p.id}`, {
                                  method: 'PATCH', headers: authHeaders(),
                                  body: JSON.stringify({ activo: true }),
                                });
                                cargar();
                              }}
                              title="Reactivar producto"
                              className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded text-xs"
                            >
                              ↩
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'historial' && <Historial productos={productos} />}

      {/* Modales */}
      {modal === 'nuevo_producto' && <ModalNuevoProducto productos={productos} onGuardado={afterModal} onClose={() => setModal(null)} />}
      {modal !== null && typeof modal === 'object' && modal.tipo === 'editar_producto' && (
        <ModalEditarProducto producto={modal.producto} productos={productos} onGuardado={afterModal} onClose={() => setModal(null)} />
      )}
      {modal === 'importar_excel' && <ModalImportarProductos onGuardado={afterModal} onClose={() => setModal(null)} />}
      {modal === 'carga_inicial' && <ModalLote tipo="carga_inicial" productos={productos} onGuardado={afterModal} onClose={() => setModal(null)} />}
      {modal === 'reposicion' && <ModalLote tipo="reposicion" productos={productos} onGuardado={afterModal} onClose={() => setModal(null)} />}
      {modal !== null && typeof modal === 'object' && modal.tipo === 'merma_ajuste' && (
        <ModalMermaAjuste producto={modal.producto} onGuardado={afterModal} onClose={() => setModal(null)} />
      )}

      {/* Editar evento */}
      {modal === 'editar_evento' && (
        <ModalEditarEvento evento={eventoActivo} onGuardado={afterModal} onClose={() => setModal(null)} />
      )}

      {/* Cerrar evento */}
      {modal === 'cerrar_evento' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">¿Cerrar evento?</h3>
            <p className="text-sm text-gray-600 mb-5">
              Se cerrará <strong>{eventoActivo.nombre}</strong>. No se podrán registrar más movimientos ni ventas.
            </p>
            {cajaAbierta && cajaAbierta.evento_id === eventoActivo.id && (
              <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 mb-4" data-testid="aviso-evento-caja-abierta">
                Hay una caja abierta (abrió {cajaAbierta.nombre_apertura}). Cerrala primero desde la sección <b>Caja</b>: con una caja abierta no se puede cerrar el evento.
              </p>
            )}
            {errCerrarEvento && <p className="text-sm text-red-600 mb-4">{errCerrarEvento}</p>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setModal(null)} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
              <button onClick={cerrarEvento} disabled={!!cajaAbierta && cajaAbierta.evento_id === eventoActivo.id} className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
                Cerrar evento
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
