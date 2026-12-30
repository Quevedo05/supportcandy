import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ShoppingCart, Trash2, Plus, Minus, Printer, X, Loader2, Ban } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePermisosCarpa } from './permisosCarpa';
import { useCaja } from './cajaContext';
import { AbrirCajaForm } from './CajaPage';
import type { CarpaProducto, CarpaEvento, CarpaVenta, VentaCompleta, MedioPago } from './carpa.types';
import { MEDIO_PAGO_LABEL } from './carpa.types';
import { ahoraAR, fmtDia, fmtFechaHora } from './fechas';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;
// Comandera OCOM OCPP-80A: papel de 79,5 mm, ancho imprimible 72 mm (centrado: 3,75 mm de cada lado),
// corte parcial activado desde el driver. Nada del contenido puede pasar de AREA_IMPRIMIBLE_MM.
const PAPEL_MM = 79.5;
const AREA_IMPRIMIBLE_MM = 72;
const MARGEN_IZQ_MM = (PAPEL_MM - AREA_IMPRIMIBLE_MM) / 2;
// Espacio en blanco al final: el cortador está unos milímetros más abajo que la cabeza de impresión.
// Si el corte pasa por encima de la última línea, subir este valor; si sobra mucho papel, bajarlo.
const ESPACIO_CORTE_MM = 18;

function authHeaders() {
  const t = localStorage.getItem('sc_token');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` };
}

function fmtPrecio(n: number | string) {
  return Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Las fechas de ventas ya vienen en hora argentina: se muestran sin convertir zona (04/01/2027 13:43).
const fmtFechaAR = fmtFechaHora;

// ── Comprobante ───────────────────────────────────────────────────────────────

// Los nombres de producto y del evento los carga el usuario: se escapan para que un "<" no rompa el comprobante.
function esc(t: string) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function generarComprobanteHTML(vc: VentaCompleta, esReimpresion = false): string {
  const { venta, evento, items } = vc;
  const nro = String(venta.id).padStart(6, '0');
  const fecha = fmtFechaAR(venta.fecha);
  const anulada = Number(venta.anulada) === 1;

  const itemsHTML = items.map(it => `
    <div class="item-nombre">${esc(it.producto_nombre)}</div>
    <div class="item-row">
      <span>${it.cantidad}&nbsp;x&nbsp;$&nbsp;${fmtPrecio(it.precio_unitario)}</span>
      <span>$&nbsp;${fmtPrecio(it.subtotal)}</span>
    </div>`).join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { margin: 0; size: ${PAPEL_MM}mm auto; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; }
  body {
    font-family: 'Courier New', Courier, monospace;
    font-size: 10pt;
    /* Todo el contenido dentro de los 72 mm imprimibles, centrado en el papel de 79,5 mm */
    width: ${AREA_IMPRIMIBLE_MM}mm;
    margin-left: ${MARGEN_IZQ_MM}mm;
    padding: 3mm 0 0;
    color: #000;
    overflow-wrap: anywhere;   /* un nombre largo se parte en otra línea, nunca se corta */
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .center { text-align: center; }
  .bold   { font-weight: bold; }
  .sep    { border-top: 1px dashed #000; margin: 2mm 0; }
  .header-title  { font-size: 11pt; font-weight: bold; text-align: center; }
  .header-evento { font-size: 9pt; text-align: center; }
  .estado { font-size: 13pt; font-weight: bold; text-align: center; letter-spacing: 0; margin: 1mm 0; }
  .reimp  { font-size: 9pt; font-weight: bold; text-align: center; }
  .item-nombre { font-size: 9pt; margin-top: 1mm; }
  /* cantidad x precio a la izquierda, subtotal a la derecha; si no entran juntos, el subtotal baja a la línea siguiente sin cortarse */
  .item-row  { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 2mm; padding-left: 3mm; font-size: 9.5pt; }
  .item-row span { white-space: nowrap; }
  .item-row span:last-child { margin-left: auto; }
  .total-row { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 2mm; font-weight: bold; font-size: 11pt; margin: 1mm 0; }
  .total-row span { white-space: nowrap; }
  .total-row span:last-child { margin-left: auto; }
  .pago      { font-size: 9.5pt; }
  .footer    { text-align: center; font-size: 9pt; margin-top: 2mm; line-height: 1.4; }
  .corte     { height: ${ESPACIO_CORTE_MM}mm; }
</style>
</head>
<body>
  <div class="header-title">AGENCIA CALIDAD SAN JUAN</div>
  <div class="header-evento">${esc(evento.nombre)}${evento.lugar ? ' — ' + esc(evento.lugar) : ''}</div>
  ${esReimpresion ? '<div class="reimp">— REIMPRESIÓN —</div>' : ''}
  ${anulada ? '<div class="estado">*** ANULADA ***</div>' : ''}
  <div class="sep"></div>
  <div>Comprobante N° ${nro}</div>
  <div>${fecha}</div>
  <div class="sep"></div>
  ${itemsHTML}
  <div class="sep"></div>
  <div class="total-row"><span>TOTAL</span><span>$&nbsp;${fmtPrecio(venta.total)}</span></div>
  <div class="pago">Pago: ${MEDIO_PAGO_LABEL[venta.medio_pago]}</div>
  <div class="sep"></div>
  <div class="footer">
    <div>¡Gracias por su compra!</div>
    <div>Comprobante no válido como</div>
    <div>factura</div>
  </div>
  <div class="corte"></div>
</body>
</html>`;
}

function imprimirComprobante(htmlContent: string) {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;border:none;visibility:hidden';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(htmlContent);
  doc.close();
  iframe.onload = () => {
    try { iframe.contentWindow!.print(); } catch {}
    setTimeout(() => { if (document.body.contains(iframe)) document.body.removeChild(iframe); }, 2000);
  };
}

// ── Componentes compartidos ───────────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

function ModalAnularVenta({
  ventaId, onAnulado, onClose,
}: { ventaId: number; onAnulado: () => void; onClose: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const anular = async () => {
    if (!motivo.trim()) { setErr('El motivo es obligatorio.'); return; }
    setSaving(true);
    try {
      const r = await fetch(`${API}/carpa/ventas/${ventaId}/anular`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ motivo }),
      });
      const d = await r.json();
      if (!r.ok) { setErr(d.error); return; }
      onAnulado();
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Anular venta #${String(ventaId).padStart(6, '0')}`} onClose={onClose}>
      <p className="text-sm text-gray-600 mb-4">El stock de todos los productos se devolverá.</p>
      <label className="block text-sm font-medium text-gray-700 mb-1">Motivo *</label>
      <input
        className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 ${err ? 'border-red-400' : 'border-gray-300'}`}
        value={motivo}
        onChange={e => { setMotivo(e.target.value); setErr(''); }}
        autoFocus
        placeholder="Motivo de la anulación"
      />
      {err && <p className="text-xs text-red-600 mt-1">{err}</p>}
      <div className="flex gap-2 justify-end mt-4">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancelar</button>
        <button
          onClick={anular} disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg"
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          Anular venta
        </button>
      </div>
    </Modal>
  );
}

// ── Interfaces internas ───────────────────────────────────────────────────────

interface CartItem {
  producto_id: number;
  nombre: string;
  precio: number;
  stock_actual: number;
  cantidad: number;
}

// ── VenderPage ────────────────────────────────────────────────────────────────

export function VenderPage() {
  const { usuario } = useAuth();
  const { puede } = usePermisosCarpa();
  const { caja, cargando: cargandoCaja, recargar: recargarCaja } = useCaja();
  // Anular: cualquier venta, o solo las propias de la caja abierta (el backend vuelve a controlarlo). La lista del operativo ya trae solo su caja.
  const puedeAnular = (v: CarpaVenta) =>
    puede('ventas_anular_cualquiera')
    || (puede('ventas_anular_propias_caja') && Number(v.usuario_id) === Number(usuario?.usuarioId) && caja !== null && Number((v as CarpaVenta & { caja_id?: number }).caja_id) === caja.id);

  // Datos
  const [productos, setProductos] = useState<CarpaProducto[]>([]);
  const [eventoActivo, setEventoActivo] = useState<CarpaEvento | null>(null);
  const [ventas, setVentas] = useState<CarpaVenta[]>([]);
  const [loading, setLoading] = useState(true);

  // Carrito
  const [carrito, setCarrito] = useState<CartItem[]>([]);
  const [medioPago, setMedioPago] = useState<MedioPago>('efectivo');
  const [fechaPersonalizada, setFechaPersonalizada] = useState('');
  const [ventaAnterior, setVentaAnterior] = useState(false);
  const claveClienteRef = useRef(crypto.randomUUID());

  // UI
  const [busqueda, setBusqueda] = useState('');
  const [categoriaActiva, setCategoriaActiva] = useState('');
  // Lector de código de barras (USB, funciona como teclado): campo siempre enfocado
  const escanerRef = useRef<HTMLInputElement>(null);
  const [codigoEscaneo, setCodigoEscaneo] = useState('');
  const [avisoEscaneo, setAvisoEscaneo] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const enfocarEscaner = useCallback(() => { escanerRef.current?.focus(); }, []);
  const [guardando, setGuardando] = useState(false);
  const [errVenta, setErrVenta] = useState('');
  const [imprimirAlConfirmar, setImprimirAlConfirmar] = useState(
    () => localStorage.getItem('carpa_imprimir') !== 'false'
  );
  const [anularId, setAnularId] = useState<number | null>(null);
  const [reimprImgId, setReimprImgId] = useState<number | null>(null);

  // Cargar datos
  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [rp, rv] = await Promise.all([
        fetch(`${API}/carpa/productos`, { headers: authHeaders() }),
        fetch(`${API}/carpa/ventas?limit=10`, { headers: authHeaders() }),
      ]);
      const dp = await rp.json();
      const dv = await rv.json();
      setProductos(dp.productos ?? []);
      setVentas(dv.ventas ?? []);
      if (dp.evento_id) {
        const re = await fetch(`${API}/carpa/eventos`, { headers: authHeaders() });
        const de = await re.json();
        setEventoActivo((de.eventos as CarpaEvento[])?.find(e => e.activo === 1) ?? null);
      } else {
        setEventoActivo(null);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // El foco vuelve solo al lector cuando se carga la pantalla y cada vez que se pierde
  useEffect(() => { if (!loading && eventoActivo) enfocarEscaner(); }, [loading, eventoActivo, enfocarEscaner]);
  // Si nada tiene el foco (por ejemplo al cerrar un diálogo) y llega una tecla, el lector la recibe
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (anularId !== null || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.activeElement !== document.body) return;
      if (e.key.length === 1 || e.key === 'Enter') enfocarEscaner();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anularId, enfocarEscaner]);
  useEffect(() => {
    if (!avisoEscaneo || avisoEscaneo.tipo === 'error') return;
    const t = setTimeout(() => setAvisoEscaneo(null), 2500);
    return () => clearTimeout(t);
  }, [avisoEscaneo]);

  // Operaciones de carrito
  const agregarAlCarrito = (p: CarpaProducto) => {
    setErrVenta('');
    const stock = Number(p.stock_actual);
    if (stock <= 0) return;
    setCarrito(prev => {
      const ex = prev.find(it => it.producto_id === p.id);
      if (ex) {
        if (ex.cantidad >= stock) return prev;
        return prev.map(it => it.producto_id === p.id ? { ...it, cantidad: it.cantidad + 1 } : it);
      }
      return [...prev, { producto_id: p.id, nombre: p.nombre, precio: Number(p.precio), stock_actual: stock, cantidad: 1 }];
    });
  };

  // Escaneo: suma 1 por lectura. Si el código no existe o no hay stock, avisa y deja el detalle intacto.
  const escanear = (crudo: string) => {
    const codigo = crudo.trim();
    if (!codigo) return;
    const p = productos.find(x => x.codigo_barras === codigo);
    if (!p) { setAvisoEscaneo({ tipo: 'error', texto: `El código ${codigo} no corresponde a ningún producto.` }); return; }
    if (!p.activo) { setAvisoEscaneo({ tipo: 'error', texto: `"${p.nombre}" está desactivado.` }); return; }
    const stock = Number(p.stock_actual);
    if (stock <= 0) { setAvisoEscaneo({ tipo: 'error', texto: `"${p.nombre}" no tiene stock.` }); return; }
    const enCarrito = carrito.find(it => it.producto_id === p.id)?.cantidad ?? 0;
    if (enCarrito >= stock) { setAvisoEscaneo({ tipo: 'error', texto: `"${p.nombre}": ya está todo el stock en el detalle (${stock}).` }); return; }
    agregarAlCarrito(p);
    setAvisoEscaneo({ tipo: 'ok', texto: `+1 ${p.nombre} (${enCarrito + 1})` });
  };

  const cambiarCantidad = (id: number, cant: number) => {
    setErrVenta('');
    if (cant <= 0) {
      setCarrito(prev => prev.filter(it => it.producto_id !== id));
    } else {
      setCarrito(prev => prev.map(it => it.producto_id === id ? { ...it, cantidad: cant } : it));
    }
  };

  // Total en centavos para evitar errores de punto flotante
  const totalCentavos = carrito.reduce((acc, it) => acc + Math.round(it.precio * 100) * it.cantidad, 0);
  const total = totalCentavos / 100;

  // Categorías disponibles
  const categorias = useMemo(() =>
    Array.from(new Set(productos.filter(p => p.activo && p.categoria).map(p => p.categoria!))).sort(),
    [productos]
  );

  // Productos filtrados para el catálogo
  const productosFiltrados = useMemo(() =>
    productos.filter(p => {
      if (!p.activo) return false;
      if (categoriaActiva && p.categoria !== categoriaActiva) return false;
      if (busqueda.trim() && !p.nombre.toLowerCase().includes(busqueda.toLowerCase()) && !(p.codigo_barras ?? '').includes(busqueda.trim())) return false;
      return true;
    }).sort((a, b) => Number(a.stock_actual) > 0 ? -1 : Number(b.stock_actual) > 0 ? 1 : 0),
    [productos, categoriaActiva, busqueda]
  );

  // Fechas del evento (días 'YYYY-MM-DD'; el backend ya las normaliza) y límites para "venta anterior"
  const inicioEvento = eventoActivo ? eventoActivo.fecha_inicio.slice(0, 10) : '';
  const finEvento = eventoActivo?.fecha_fin ? eventoActivo.fecha_fin.slice(0, 10) : '';
  const eventoNoIniciado = !!eventoActivo && ahoraAR().dia < inicioEvento;
  const limitesFecha = (() => {
    const a = ahoraAR();
    const ahoraLocal = `${a.dia}T${a.hora}`;
    const finLocal = finEvento ? `${finEvento}T23:59` : '';
    // Sin permiso para otras fechas (operativo) la hora más temprana es la APERTURA de la caja abierta
    const desdeCaja = !puede('ventas_fecha_anterior') && caja ? caja.abierta_en.slice(0, 16).replace(' ', 'T') : '';
    return { min: desdeCaja && desdeCaja > `${inicioEvento}T00:00` ? desdeCaja : `${inicioEvento}T00:00`, max: finLocal && finLocal < ahoraLocal ? finLocal : ahoraLocal };
  })();

  // Confirmar venta
  const confirmarVenta = async () => {
    if (!carrito.length || guardando || eventoNoIniciado) return;
    setErrVenta('');
    if (ventaAnterior && fechaPersonalizada) {
      if (fechaPersonalizada > limitesFecha.max) { setErrVenta(`La fecha de la venta no puede ser futura ni posterior al fin del evento (máximo ${fmtFechaHora(limitesFecha.max)}).`); return; }
      if (fechaPersonalizada < limitesFecha.min) { setErrVenta(`La fecha de la venta no puede ser anterior a ${fmtFechaHora(limitesFecha.min)}${puede('ventas_fecha_anterior') ? ' (inicio del evento)' : ' (apertura de la caja)'}.`); return; }
    }
    setGuardando(true);
    try {
      const r = await fetch(`${API}/carpa/ventas`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({
          clave_cliente: claveClienteRef.current,
          medio_pago: medioPago,
          fecha: (ventaAnterior && fechaPersonalizada) || null,
          items: carrito.map(it => ({ producto_id: it.producto_id, cantidad: it.cantidad })),
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErrVenta(d.error);
        if (d.codigo === 'CAJA_CERRADA' || d.codigo === 'CAJA_CAMBIO') await recargarCaja();
        return; // carrito intacto
      }
      if (imprimirAlConfirmar) {
        imprimirComprobante(generarComprobanteHTML(d as VentaCompleta));
      }
      // Reset carrito y generar nueva clave para la próxima venta
      setCarrito([]);
      setFechaPersonalizada('');
      setVentaAnterior(false);
      claveClienteRef.current = crypto.randomUUID();
      await cargar();
    } finally {
      setGuardando(false);
    }
  };

  // Reimprimir
  const reimprimir = async (id: number) => {
    setReimprImgId(id);
    try {
      const r = await fetch(`${API}/carpa/ventas/${id}`, { headers: authHeaders() });
      const d = await r.json();
      if (r.ok) imprimirComprobante(generarComprobanteHTML(d as VentaCompleta, true));
    } finally { setReimprImgId(null); }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  if (loading) {
    return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-emerald-600" size={32} /></div>;
  }

  if (eventoActivo && !cargandoCaja && !caja && puede('cajas_operar')) {
    return <div className="py-10"><AbrirCajaForm /></div>;
  }

  if (!eventoActivo) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-gray-400">
        <ShoppingCart size={48} className="mb-4 opacity-30" />
        <p className="text-lg font-medium">No hay evento activo</p>
        {puede('eventos_gestionar')
          ? <p className="text-sm mt-1">Creá un evento desde la pestaña <strong>Inventario</strong>.</p>
          : <p className="text-sm mt-1">Esperá a que el administrador cree un evento.</p>}
      </div>
    );
  }

  return (
    <div
      // Después de cualquier clic el foco vuelve al lector, para que el Enter del lector nunca active un botón
      onClick={e => { const t = e.target as HTMLElement; if (anularId === null && !t.closest('input, select, textarea')) setTimeout(enfocarEscaner, 0); }}
    >
      {eventoNoIniciado && (
        <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          El evento empieza el {fmtDia(inicioEvento)}. Todavía no se pueden registrar ventas
        </div>
      )}
      {/* Contenido principal: catálogo + carrito */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-5">

        {/* ── Catálogo ── */}
        <div>
          {/* Lector de código de barras */}
          <div className="mb-3">
            <input
              ref={escanerRef}
              data-testid="input-escaner"
              type="text"
              autoComplete="off"
              className="w-full px-3 py-2 border-2 border-emerald-300 bg-emerald-50/40 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="Escaneá un código de barras (cada lectura suma 1)"
              value={codigoEscaneo}
              disabled={eventoNoIniciado}
              onChange={e => setCodigoEscaneo(e.target.value)}
              onBlur={() => setTimeout(() => { if (document.activeElement === document.body) enfocarEscaner(); }, 50)}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                e.preventDefault(); e.stopPropagation();   // el Enter del lector nunca confirma la venta
                const c = codigoEscaneo;
                setCodigoEscaneo('');
                escanear(c);
                enfocarEscaner();
              }}
            />
            {avisoEscaneo && (
              <p
                role={avisoEscaneo.tipo === 'error' ? 'alert' : 'status'}
                data-testid="aviso-escaneo"
                className={`mt-1 text-sm rounded-lg px-3 py-2 border ${avisoEscaneo.tipo === 'error' ? 'text-red-700 bg-red-50 border-red-200 font-medium' : 'text-emerald-800 bg-emerald-50 border-emerald-200'}`}
              >
                {avisoEscaneo.texto}
              </p>
            )}
          </div>
          {/* Búsqueda + categorías */}
          <div className="flex gap-2 mb-3 flex-wrap">
            <input
              className="flex-1 min-w-48 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="Buscar producto..."
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                e.preventDefault(); e.stopPropagation();
                // Si lo escrito es exactamente un código, se toma como lectura
                if (productos.some(x => x.codigo_barras === busqueda.trim())) { escanear(busqueda); setBusqueda(''); enfocarEscaner(); }
              }}
            />
          </div>
          {categorias.length > 0 && (
            <div className="flex gap-2 flex-wrap mb-3">
              <button
                onClick={() => setCategoriaActiva('')}
                className={`px-3 py-1.5 text-xs rounded-full border font-medium transition ${!categoriaActiva ? 'bg-emerald-700 text-white border-emerald-700' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
              >
                Todos
              </button>
              {categorias.map(c => (
                <button
                  key={c}
                  onClick={() => setCategoriaActiva(c === categoriaActiva ? '' : c)}
                  className={`px-3 py-1.5 text-xs rounded-full border font-medium transition ${c === categoriaActiva ? 'bg-emerald-700 text-white border-emerald-700' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {/* Grid de productos */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
            {productosFiltrados.length === 0 && (
              <p className="col-span-full text-center text-gray-400 py-10">Sin productos</p>
            )}
            {productosFiltrados.map(p => {
              const stock = Number(p.stock_actual);
              const sinStock = stock <= 0;
              const enCarrito = carrito.find(it => it.producto_id === p.id);
              return (
                <button
                  key={p.id}
                  onClick={() => agregarAlCarrito(p)}
                  disabled={sinStock}
                  className={[
                    'flex flex-col items-start p-3 rounded-xl border text-left transition',
                    sinStock
                      ? 'opacity-40 cursor-not-allowed bg-gray-50 border-gray-200'
                      : enCarrito
                        ? 'bg-emerald-50 border-emerald-400 hover:bg-emerald-100'
                        : 'bg-white border-gray-200 hover:bg-emerald-50 hover:border-emerald-300',
                  ].join(' ')}
                >
                  <span className="text-sm font-medium text-gray-800 leading-tight mb-1 line-clamp-2">{p.nombre}</span>
                  <span className="text-sm font-bold text-emerald-800">${fmtPrecio(p.precio)}</span>
                  <span className={`text-xs mt-0.5 ${sinStock ? 'text-red-500' : stock <= Number(p.stock_minimo) && Number(p.stock_minimo) > 0 ? 'text-amber-500' : 'text-gray-400'}`}>
                    {sinStock ? 'Sin stock' : `Stock: ${stock}`}
                    {enCarrito ? ` (en carrito: ${enCarrito.cantidad})` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Carrito ── */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col">
          <div className="px-5 py-3 border-b flex items-center gap-2">
            <ShoppingCart size={18} className="text-emerald-700" />
            <h2 className="font-semibold text-gray-800">Detalle de venta</h2>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 min-h-[180px]">
            {carrito.length === 0 ? (
              <p className="text-center text-gray-400 text-sm py-8">Seleccioná productos del catálogo</p>
            ) : (
              carrito.map(item => (
                <div key={item.producto_id} className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{item.nombre}</p>
                    <p className="text-xs text-gray-400">${fmtPrecio(item.precio)} c/u</p>
                  </div>
                  {/* Contador */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => cambiarCantidad(item.producto_id, item.cantidad - 1)}
                      className="w-6 h-6 flex items-center justify-center rounded bg-gray-100 hover:bg-gray-200 text-gray-700"
                    >
                      <Minus size={12} />
                    </button>
                    <input
                      type="number" min={1} max={item.stock_actual}
                      value={item.cantidad}
                      onChange={e => cambiarCantidad(item.producto_id, parseInt(e.target.value) || 1)}
                      className="w-10 text-center border border-gray-300 rounded text-sm py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <button
                      onClick={() => cambiarCantidad(item.producto_id, item.cantidad + 1)}
                      disabled={item.cantidad >= item.stock_actual}
                      className="w-6 h-6 flex items-center justify-center rounded bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-40"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <span className="text-sm font-medium w-20 text-right shrink-0">
                    ${fmtPrecio(Math.round(item.precio * 100) * item.cantidad / 100)}
                  </span>
                  <button
                    onClick={() => cambiarCantidad(item.producto_id, 0)}
                    className="text-gray-300 hover:text-red-500 shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Footer del carrito */}
          <div className="px-5 py-4 border-t space-y-3">
            {/* Total */}
            <div className="flex justify-between items-baseline">
              <span className="text-sm text-gray-600">TOTAL</span>
              <span className="text-2xl font-bold text-emerald-900">${fmtPrecio(total)}</span>
            </div>

            {/* Medio de pago */}
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.entries(MEDIO_PAGO_LABEL) as [MedioPago, string][]).map(([k, v]) => (
                <button
                  key={k}
                  onClick={() => setMedioPago(k)}
                  className={[
                    'py-2 px-2 text-xs font-medium rounded-lg border transition',
                    medioPago === k
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50',
                  ].join(' ')}
                >
                  {v}
                </button>
              ))}
            </div>

            {/* Venta anterior (opcional): la fecha queda oculta salvo que se pida */}
            {(puede('ventas_fecha_anterior') || puede('ventas_hora_anterior_caja')) && <div>
              {!ventaAnterior ? (
                <button
                  type="button"
                  onClick={() => setVentaAnterior(true)}
                  className="text-xs text-emerald-700 hover:text-emerald-900 hover:underline font-medium"
                >
                  Cargar una venta anterior
                </button>
              ) : (
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs text-gray-600 font-medium">Fecha y hora de la venta</label>
                    <button
                      type="button"
                      onClick={() => { setVentaAnterior(false); setFechaPersonalizada(''); setErrVenta(''); }}
                      className="text-xs text-gray-500 hover:text-gray-700 hover:underline"
                    >
                      Cancelar
                    </button>
                  </div>
                  <input
                    type="datetime-local"
                    min={limitesFecha.min}
                    max={limitesFecha.max}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    value={fechaPersonalizada}
                    onChange={e => { setFechaPersonalizada(e.target.value); setErrVenta(''); }}
                  />
                  <p className="text-[11px] text-gray-500 mt-1">
                    Desde {fmtFechaHora(limitesFecha.min)} hasta {fmtFechaHora(limitesFecha.max)} (hora de Argentina). Vacío = ahora.
                  </p>
                </div>
              )}
            </div>}

            {/* Opción imprimir */}
            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
              <input
                type="checkbox"
                checked={imprimirAlConfirmar}
                onChange={e => {
                  setImprimirAlConfirmar(e.target.checked);
                  localStorage.setItem('carpa_imprimir', e.target.checked ? 'true' : 'false');
                }}
                className="rounded"
              />
              <Printer size={14} className="text-gray-500" />
              <span className="text-gray-700">Imprimir al confirmar</span>
            </label>

            {/* Error */}
            {errVenta && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errVenta}</p>
            )}

            {/* Botón confirmar */}
            <button
              // detail === 0: activación por teclado (Enter/Espacio). La venta solo se confirma con clic o toque.
              onClick={e => { if (e.detail === 0) { enfocarEscaner(); return; } confirmarVenta(); }}
              data-testid="confirmar-venta"
              disabled={!carrito.length || guardando || eventoNoIniciado}
              className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2"
            >
              {guardando && <Loader2 size={16} className="animate-spin" />}
              {guardando ? 'Registrando…' : 'Confirmar venta'}
            </button>
          </div>
        </div>
      </div>

      {/* ── Últimas ventas ── */}
      <div className="mt-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Últimas ventas</h3>
        {ventas.length === 0 ? (
          <p className="text-sm text-gray-400">Sin ventas registradas en este evento.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                <tr>
                  {['N°', 'Fecha', 'Items', 'Total', 'Pago', 'Estado', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {ventas.map(v => {
                  const anulada = Number(v.anulada) === 1;
                  return (
                    <tr key={v.id} className={anulada ? 'opacity-50' : 'hover:bg-gray-50'}>
                      <td className="px-4 py-3 font-mono text-gray-500">{String(v.id).padStart(6, '0')}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">{fmtFechaAR(v.fecha)}</td>
                      <td className="px-4 py-3 text-gray-500">—</td>
                      <td className="px-4 py-3 font-medium">${fmtPrecio(v.total)}</td>
                      <td className="px-4 py-3 text-gray-600">{MEDIO_PAGO_LABEL[v.medio_pago]}</td>
                      <td className="px-4 py-3">
                        {anulada
                          ? <span className="inline-flex items-center gap-1 text-xs text-red-600 bg-red-50 px-2 py-0.5 rounded-full"><Ban size={10} />Anulada</span>
                          : <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">OK</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <button
                            onClick={() => reimprimir(v.id)}
                            disabled={reimprImgId === v.id}
                            className="flex items-center gap-1 text-xs text-gray-500 hover:text-emerald-700 hover:underline disabled:opacity-50"
                          >
                            {reimprImgId === v.id ? <Loader2 size={12} className="animate-spin" /> : <Printer size={12} />}
                            Reimprimir
                          </button>
                          {!anulada && puedeAnular(v) && (
                            <button
                              onClick={() => setAnularId(v.id)}
                              className="flex items-center gap-1 text-xs text-red-500 hover:text-red-700 hover:underline"
                            >
                              <Ban size={12} /> Anular
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modales */}
      {anularId !== null && (
        <ModalAnularVenta
          ventaId={anularId}
          onAnulado={() => { setAnularId(null); cargar(); }}
          onClose={() => setAnularId(null)}
        />
      )}
    </div>
  );
}
