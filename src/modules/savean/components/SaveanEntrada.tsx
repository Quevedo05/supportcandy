import { useState } from 'react';
import { useSavean } from '../context/SaveanContext';
import { ChevronLeft, ChevronRight, Check, Plus, Trash2, Search, ClipboardList, Beef, Leaf, Ban, Printer } from 'lucide-react';

const API_URL = (import.meta.env as any).VITE_API_URL || 'http://localhost:3000/api';

function getToken() {
  return localStorage.getItem('sc_token') || '';
}

// ─── Catálogo de provincias SAG ───────────────────────────────────────────────
const PROVINCIAS_SAG = [
  { cod: '02', nombre: 'Capital Federal / CABA' },
  { cod: '06', nombre: 'Buenos Aires' },
  { cod: '10', nombre: 'Catamarca' },
  { cod: '22', nombre: 'Chaco' },
  { cod: '26', nombre: 'Chubut' },
  { cod: '14', nombre: 'Córdoba' },
  { cod: '18', nombre: 'Corrientes' },
  { cod: '30', nombre: 'Entre Ríos' },
  { cod: '34', nombre: 'Formosa' },
  { cod: '38', nombre: 'Jujuy' },
  { cod: '42', nombre: 'La Pampa' },
  { cod: '46', nombre: 'La Rioja' },
  { cod: '50', nombre: 'Mendoza' },
  { cod: '54', nombre: 'Misiones' },
  { cod: '58', nombre: 'Neuquén' },
  { cod: '62', nombre: 'Río Negro' },
  { cod: '66', nombre: 'Salta' },
  { cod: '70', nombre: 'San Juan' },
  { cod: '74', nombre: 'San Luis' },
  { cod: '78', nombre: 'Santa Cruz' },
  { cod: '82', nombre: 'Santa Fe' },
  { cod: '86', nombre: 'Santiago del Estero' },
  { cod: '94', nombre: 'Tierra del Fuego' },
  { cod: '90', nombre: 'Tucumán' },
];

// ─── Localidades argentinas ───────────────────────────────────────────────────
const LOCALIDADES_ARG = [
  // Buenos Aires
  '9 de Julio', 'Azul', 'Bahía Blanca', 'Campana', 'Chascomús', 'Chivilcoy', 'Junín',
  'La Plata', 'Lanús', 'Lomas de Zamora', 'Luján', 'Mar del Plata', 'Mercedes', 'Morón',
  'Olavarría', 'Pergamino', 'Pilar', 'Quilmes', 'San Isidro', 'San Nicolás de los Arroyos',
  'Tandil', 'Tigre', 'Zárate',
  // CABA
  'Ciudad Autónoma de Buenos Aires',
  // Catamarca
  'Andalgalá', 'Belén', 'San Fernando del Valle de Catamarca', 'Santa María',
  // Chaco
  'Presidencia Roque Sáenz Peña', 'Resistencia',
  // Chubut
  'Comodoro Rivadavia', 'Esquel', 'Puerto Madryn', 'Rawson (Chubut)', 'Trelew',
  // Córdoba
  'Bell Ville', 'Córdoba', 'Río Cuarto', 'Río Tercero', 'San Francisco', 'Villa María',
  // Corrientes
  'Corrientes', 'Goya', 'Mercedes (Corrientes)',
  // Entre Ríos
  'Concordia', 'Gualeguaychú', 'Paraná',
  // Formosa
  'Clorinda', 'Formosa',
  // Jujuy
  'Palpalá', 'San Pedro de Jujuy', 'San Salvador de Jujuy',
  // La Pampa
  'General Pico', 'Santa Rosa',
  // La Rioja
  'Chilecito', 'La Rioja',
  // Mendoza
  'General Alvear', 'Godoy Cruz', 'Guaymallén', 'Las Heras', 'Luján de Cuyo',
  'Maipú', 'Mendoza', 'San Martín (Mendoza)', 'San Rafael', 'Tunuyán',
  // Misiones
  'Posadas',
  // Neuquén
  'Cutral Có', 'Neuquén', 'San Martín de los Andes', 'Zapala',
  // Río Negro
  'Allen', 'Cipolletti', 'General Roca', 'San Carlos de Bariloche', 'Viedma',
  // Salta
  'Cafayate', 'Orán', 'Salta', 'Tartagal',
  // San Juan
  'Albardón', 'Angaco', 'Calingasta', 'Caucete', 'Chimbas', 'Iglesia',
  'Jáchal', 'Rawson (San Juan)', 'Rivadavia', 'San Juan', 'Santa Lucía',
  'Sarmiento (San Juan)', 'Valle Fértil', 'Zonda',
  // San Luis
  'Merlo', 'San Luis', 'Villa Mercedes',
  // Santa Cruz
  'Caleta Olivia', 'Río Gallegos',
  // Santa Fe
  'Rafaela', 'Rosario', 'Santa Fe', 'Santo Tomé', 'Venado Tuerto', 'Villa Constitución',
  // Santiago del Estero
  'La Banda', 'Santiago del Estero',
  // Tierra del Fuego
  'Río Grande', 'Ushuaia',
  // Tucumán
  'Concepción (Tucumán)', 'San Miguel de Tucumán', 'Tafí Viejo', 'Yerba Buena',
].sort((a, b) => a.localeCompare(b, 'es'));

// ─── Catálogo de productos SAG ────────────────────────────────────────────────
const PRODUCTOS_SAG = [
  { codigo: 1, nombre: 'Aceituna' }, { codigo: 2, nombre: 'Acelga' },
  { codigo: 3, nombre: 'Achicoria' }, { codigo: 88, nombre: 'Acusy' },
  { codigo: 5, nombre: 'Ajo' }, { codigo: 4, nombre: 'Ají' },
  { codigo: 6, nombre: 'Albahaca' }, { codigo: 7, nombre: 'Alcaucil' },
  { codigo: 103, nombre: 'Alcayota' }, { codigo: 83, nombre: 'Alfalfa' },
  { codigo: 8, nombre: 'Almendra' }, { codigo: 9, nombre: 'Ananá' },
  { codigo: 10, nombre: 'Apio' }, { codigo: 89, nombre: 'Arándano' },
  { codigo: 85, nombre: 'Aromáticas' }, { codigo: 11, nombre: 'Arveja' },
  { codigo: 12, nombre: 'Avellano' }, { codigo: 109, nombre: 'Babaco' },
  { codigo: 13, nombre: 'Banana' }, { codigo: 14, nombre: 'Batata' },
  { codigo: 15, nombre: 'Berenjena' }, { codigo: 106, nombre: 'Bergamota' },
  { codigo: 16, nombre: 'Berro' }, { codigo: 18, nombre: 'Bruselas' },
  { codigo: 17, nombre: 'Brócoli' }, { codigo: 92, nombre: 'Carambola' },
  { codigo: 19, nombre: 'Cardo' }, { codigo: 20, nombre: 'Castaña' },
  { codigo: 21, nombre: 'Cebolla' }, { codigo: 22, nombre: 'Cebolla Verdeo' },
  { codigo: 23, nombre: 'Cereza' }, { codigo: 24, nombre: 'Champignon' },
  { codigo: 25, nombre: 'Chauchas' }, { codigo: 26, nombre: 'Chirimoya' },
  { codigo: 27, nombre: 'Choclo' }, { codigo: 104, nombre: 'Cibullete' },
  { codigo: 93, nombre: 'Cidra' }, { codigo: 102, nombre: 'Cilantro' },
  { codigo: 28, nombre: 'Ciruela' }, { codigo: 86, nombre: 'Coco' },
  { codigo: 29, nombre: 'Coliflor' }, { codigo: 30, nombre: 'Damasco' },
  { codigo: 31, nombre: 'Durazno' }, { codigo: 32, nombre: 'Echalote' },
  { codigo: 33, nombre: 'Endivia' }, { codigo: 84, nombre: 'Escarola' },
  { codigo: 34, nombre: 'Espárrago' }, { codigo: 35, nombre: 'Espinaca' },
  { codigo: 36, nombre: 'Frambuesa' }, { codigo: 114, nombre: 'Frutas Finas' },
  { codigo: 37, nombre: 'Frutillas' }, { codigo: 38, nombre: 'Granada' },
  { codigo: 115, nombre: 'Guanábana' }, { codigo: 39, nombre: 'Guayaba' },
  { codigo: 40, nombre: 'Guinda' }, { codigo: 41, nombre: 'Haba' },
  { codigo: 42, nombre: 'Higo' }, { codigo: 43, nombre: 'Hinojo' },
  { codigo: 44, nombre: 'Kakí' }, { codigo: 45, nombre: 'Kinoto' },
  { codigo: 46, nombre: 'Kiwi' }, { codigo: 47, nombre: 'Lechuga' },
  { codigo: 48, nombre: 'Lima' }, { codigo: 49, nombre: 'Limón' },
  { codigo: 50, nombre: 'Litchi' }, { codigo: 94, nombre: 'Lucuma' },
  { codigo: 110, nombre: 'Mamón' }, { codigo: 51, nombre: 'Mandarina' },
  { codigo: 87, nombre: 'Mandioca' }, { codigo: 52, nombre: 'Mango' },
  { codigo: 53, nombre: 'Manzana' }, { codigo: 96, nombre: 'Maracuyá' },
  { codigo: 54, nombre: 'Melón' }, { codigo: 55, nombre: 'Membrillo' },
  { codigo: 105, nombre: 'Mineola' }, { codigo: 56, nombre: 'Naranja' },
  { codigo: 57, nombre: 'Níspero' }, { codigo: 101, nombre: 'Nabo' },
  { codigo: 58, nombre: 'Nuez' }, { codigo: 59, nombre: 'Palta' },
  { codigo: 60, nombre: 'Papa' }, { codigo: 61, nombre: 'Papaya' },
  { codigo: 108, nombre: 'Pasionaria' }, { codigo: 62, nombre: 'Pelón' },
  { codigo: 63, nombre: 'Pepino' }, { codigo: 111, nombre: 'Pepino Dulce' },
  { codigo: 64, nombre: 'Pera' }, { codigo: 65, nombre: 'Perejil' },
  { codigo: 66, nombre: 'Pimiento' }, { codigo: 67, nombre: 'Pomelo' },
  { codigo: 68, nombre: 'Puerro' }, { codigo: 69, nombre: 'Rabanito' },
  { codigo: 70, nombre: 'Radicha' }, { codigo: 71, nombre: 'Remolacha' },
  { codigo: 72, nombre: 'Repollo' }, { codigo: 73, nombre: 'Sandía' },
  { codigo: 82, nombre: 'Soja' }, { codigo: 74, nombre: 'Tomate Perita' },
  { codigo: 75, nombre: 'Tomate Redondo' }, { codigo: 76, nombre: 'Tuna' },
  { codigo: 112, nombre: 'Uchuva' }, { codigo: 77, nombre: 'Uva' },
  { codigo: 78, nombre: 'Zanahoria' }, { codigo: 79, nombre: 'Zapallito' },
  { codigo: 80, nombre: 'Zapallo' }, { codigo: 81, nombre: 'Zapallo Anquito' },
  { codigo: 107, nombre: 'Papa Semilla' }, { codigo: 95, nombre: 'Cajones Vacíos' },
];

interface ProductoIngresado {
  codigo: number;
  nombre: string;
  cant_bultos: number;
  kg_bulto: number;
  kg_totales: number;
}

// ─── estilos compartidos ───────────────────────────────────────────────────────
const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent';

function LocalidadSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const esOtra = value !== '' && !LOCALIDADES_ARG.includes(value);
  const [modo, setModo] = useState<'lista' | 'texto'>(esOtra ? 'texto' : 'lista');

  const handleSelect = (val: string) => {
    if (val === '__otra__') {
      setModo('texto');
      onChange('');
    } else {
      setModo('lista');
      onChange(val);
    }
  };

  return (
    <div className="space-y-1.5">
      <select
        className={inputCls}
        value={modo === 'texto' ? '__otra__' : value}
        onChange={e => handleSelect(e.target.value)}
      >
        <option value="">Seleccioná localidad</option>
        {LOCALIDADES_ARG.map(l => <option key={l} value={l}>{l}</option>)}
        <option value="__otra__">Otra (escribir)...</option>
      </select>
      {modo === 'texto' && (
        <input
          className={inputCls}
          placeholder="Escribí la localidad..."
          value={value}
          onChange={e => onChange(e.target.value)}
          autoFocus
        />
      )}
    </div>
  );
}
const labelCls = 'block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1';
const btnPrimary = 'flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-lg transition disabled:opacity-50';
const btnSecondary = 'flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg transition';

// ─── Step 1: Registro en planilla ─────────────────────────────────────────────
interface Step1Data {
  barreraId: string;
  tipoVehiculo: 'auto' | 'colectivo' | 'camion' | '';
  patente: string;
  procedencia: string;
  decomisoCg: string;
  decomisoCFruta: string;
  generarActa: boolean;
  esCargaCarnica: boolean;
}

function Step1({
  data, onChange, barreras, planillaId, onPlanillaCreada, onEntradaCreada, onNext, onCancelar,
}: {
  data: Step1Data;
  onChange: (d: Partial<Step1Data>) => void;
  barreras: { id: string; nombre: string; activa: boolean }[];
  planillaId: string;
  onPlanillaCreada: (id: string) => void;
  onEntradaCreada: (id: string) => void;
  onNext: () => void;
  onCancelar: () => void;
}) {
  const [cargando, setCargando] = useState(false);
  const [err, setErr] = useState('');

  const handleBarreraChange = async (barreraId: string) => {
    onChange({ barreraId });
    if (!barreraId) return;
    try {
      const res = await fetch(`${API_URL}/savean/entrada/planilla-actual?barreraId=${barreraId}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await res.json();
      if (res.ok) {
        onPlanillaCreada(data.id);
      } else {
        setErr(`Error al obtener planilla (${res.status}): ${data.error || JSON.stringify(data)}`);
      }
    } catch (e: any) {
      setErr(`Error de conexión al obtener planilla: ${e?.message || e}`);
    }
  };

  const handleGuardar = async () => {
    if (!data.barreraId || !data.tipoVehiculo || !data.patente.trim() || !data.procedencia.trim()) {
      setErr('Completá barrera, tipo de vehículo, patente y procedencia.');
      return;
    }
    if (!planillaId) { setErr('No se pudo obtener la planilla del día. Seleccioná la barrera.'); return; }
    setCargando(true);
    setErr('');
    try {
      const res = await fetch(`${API_URL}/savean/entrada/entradas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({
          planillaId,
          tipoVehiculo: data.tipoVehiculo,
          patente: data.patente,
          procedencia: data.procedencia,
          decomisoCg: data.decomisoCg ? parseFloat(data.decomisoCg) : null,
          decomisoCFruta: data.decomisoCFruta || null,
        }),
      });
      if (!res.ok) { const d = await res.json(); setErr(d.error || 'Error al registrar.'); return; }
      const entrada = await res.json();
      onEntradaCreada(entrada.id);
      if (data.generarActa) {
        onNext();
      } else {
        onChange({ tipoVehiculo: '', patente: '', procedencia: '', decomisoCg: '', decomisoCFruta: '', generarActa: false });
        setErr('');
        alert('Vehículo registrado en la planilla.');
      }
    } catch { setErr('Error de conexión.'); }
    finally { setCargando(false); }
  };

  return (
    <div className="space-y-5">
      <div>
        {data.generarActa && (
          <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">Paso 1 de 3</p>
        )}
        <h2 className="text-base font-bold text-gray-900">Registro en planilla de control</h2>
        <p className="text-xs text-gray-500 mt-0.5">Completá los datos del vehículo que ingresa</p>
      </div>

      {/* Barrera */}
      <div>
        <label className={labelCls}>Barrera *</label>
        <select className={inputCls} value={data.barreraId} onChange={e => handleBarreraChange(e.target.value)}>
          <option value="">Seleccioná una barrera</option>
          {barreras.filter(b => b.activa).map(b => (
            <option key={b.id} value={b.id}>{b.nombre}</option>
          ))}
        </select>
      </div>

      {/* Tipo de vehículo */}
      <div>
        <label className={labelCls}>Tipo de vehículo *</label>
        <div className="grid grid-cols-3 gap-2">
          {(['auto', 'colectivo', 'camion'] as const).map(t => (
            <button
              key={t}
              onClick={() => onChange({ tipoVehiculo: t })}
              className={`py-2.5 rounded-lg border text-sm font-semibold transition ${
                data.tipoVehiculo === t
                  ? 'bg-green-600 border-green-600 text-white'
                  : 'border-gray-300 text-gray-600 hover:border-green-400'
              }`}
            >
              {t === 'auto' ? 'Auto' : t === 'colectivo' ? 'Colectivo' : 'Camión'}
            </button>
          ))}
        </div>
      </div>

      {/* Patente y Procedencia */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Patente *</label>
          <input className={inputCls} placeholder="ABC123" value={data.patente}
            onChange={e => onChange({ patente: e.target.value.toUpperCase() })} />
        </div>
        <div>
          <label className={labelCls}>Procedencia *</label>
          <input className={inputCls} placeholder="Mendoza, San Luis..." value={data.procedencia}
            onChange={e => onChange({ procedencia: e.target.value })} />
        </div>
      </div>

      {/* Decomiso (opcional) */}
      <div>
        <label className={labelCls}>Decomiso (si corresponde)</label>
        <div className="grid grid-cols-2 gap-3">
          <input className={inputCls} type="number" placeholder="Kg decomisados" value={data.decomisoCg}
            onChange={e => onChange({ decomisoCg: e.target.value })} />
          <input className={inputCls} placeholder="Tipo de fruta/vegetal" value={data.decomisoCFruta}
            onChange={e => onChange({ decomisoCFruta: e.target.value })} />
        </div>
      </div>

      {/* ¿Generar acta? */}
      {data.tipoVehiculo !== '' && (
        <div className="space-y-2">
          <label className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg cursor-pointer">
            <input type="checkbox" checked={data.generarActa}
              onChange={e => onChange({ generarActa: e.target.checked, esCargaCarnica: e.target.checked ? data.esCargaCarnica : false })}
              className="w-4 h-4 accent-green-600" />
            <span className="text-sm font-medium text-green-800">
              Continuar con Acta + Declaración Jurada de Productos
            </span>
          </label>

          {data.generarActa && (
            <label className="flex items-center gap-3 p-3 bg-red-50 border border-red-200 rounded-lg cursor-pointer ml-4">
              <input type="checkbox" checked={data.esCargaCarnica}
                onChange={e => onChange({ esCargaCarnica: e.target.checked })}
                className="w-4 h-4 accent-red-600" />
              <div>
                <span className="text-sm font-semibold text-red-800">Lleva carga cárnica (SENASA)</span>
                <p className="text-xs text-red-500 mt-0.5">Activa el seguimiento para el Punto de Control</p>
              </div>
            </label>
          )}
        </div>
      )}

      {err && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</p>}

      <div className="flex gap-3 pt-2">
        <button onClick={onCancelar} className={btnSecondary}><ChevronLeft size={15} />Cancelar</button>
        <button onClick={handleGuardar} disabled={cargando} className={btnPrimary}>
          {cargando ? 'Guardando...' : data.generarActa ? <><span>Siguiente</span><ChevronRight size={15} /></> : <><Check size={15} /><span>Registrar vehículo</span></>}
        </button>
      </div>
    </div>
  );
}

// ─── Step 2: Acta Fitozoosanitaria ────────────────────────────────────────────
interface Step2Data {
  actaTipo: string;
  actaControl: string;
  localidad: string;
  departamento: string;
  provincia: string;
  interesadoNombre: string;
  interesadoDni: string;
  interesadoDomicilio: string;
  interesadoLocalidad: string;
  interesadoProvincia: string;
  vehiculo: string;
  chasis: string;
  acoplado: string;
  procedenteDe: string;
  destino: string;
  declaracion: string;
}

function Step2({ data, onChange, onNext, onBack }: {
  data: Step2Data;
  onChange: (d: Partial<Step2Data>) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const [err2, setErr2] = useState('');
  const tipos = [
    { v: 'inspeccion', l: 'Inspección' },
    { v: 'rechazo', l: 'Rechazo' },
    { v: 'decomiso', l: 'Decomiso' },
    { v: 'infraccion', l: 'Infracción' },
    { v: 'constatacion', l: 'Constatación' },
  ];

  const handleNext = () => {
    if (!data.actaTipo)                   { setErr2('Seleccioná el tipo de acta.'); return; }
    if (!data.localidad.trim())           { setErr2('Completá la localidad del control.'); return; }
    if (!data.departamento.trim())        { setErr2('Completá el departamento del control.'); return; }
    if (!data.provincia.trim())           { setErr2('Completá la provincia del control.'); return; }
    if (!data.interesadoNombre.trim())    { setErr2('Completá el nombre del interesado.'); return; }
    if (!data.interesadoDni.trim())       { setErr2('Completá el DNI del interesado.'); return; }
    if (!data.interesadoDomicilio.trim()) { setErr2('Completá el domicilio del interesado.'); return; }
    if (!data.interesadoLocalidad.trim()) { setErr2('Completá la localidad del interesado.'); return; }
    if (!data.interesadoProvincia.trim()) { setErr2('Completá la provincia del interesado.'); return; }
    if (!data.vehiculo.trim())            { setErr2('Completá el vehículo (marca/modelo).'); return; }
    if (!data.chasis.trim())              { setErr2('Completá el Chasis N°.'); return; }
    if (!data.procedenteDe.trim())        { setErr2('Completá la procedencia.'); return; }
    if (!data.destino.trim())             { setErr2('Completá el destino.'); return; }
    if (!data.declaracion.trim())         { setErr2('Completá la declaración del señor.'); return; }
    setErr2('');
    onNext();
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">Paso 2 de 3</p>
        <h2 className="text-base font-bold text-gray-900">Acta Fitozoosanitaria</h2>
      </div>

      {/* Tipo de acta */}
      <div>
        <label className={labelCls}>Tipo de acta *</label>
        <div className="flex flex-wrap gap-2">
          {tipos.map(t => (
            <button key={t.v} onClick={() => onChange({ actaTipo: t.v })}
              className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition ${
                data.actaTipo === t.v ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-600 hover:border-green-400'
              }`}>
              {t.l}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelCls}>Control</label>
        <input className={inputCls} value={data.actaControl} onChange={e => onChange({ actaControl: e.target.value })} />
      </div>

      {/* Lugar */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Lugar del control</p>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={data.localidad} onChange={e => onChange({ localidad: e.target.value })} /></div>
          <div><label className={labelCls}>Departamento *</label>
            <input className={inputCls} value={data.departamento} onChange={e => onChange({ departamento: e.target.value })} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={inputCls} value={data.provincia} onChange={e => onChange({ provincia: e.target.value })} /></div>
        </div>
      </div>

      {/* Interesado */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Interesado</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Nombre completo *</label>
            <input className={inputCls} value={data.interesadoNombre} onChange={e => onChange({ interesadoNombre: e.target.value })} /></div>
          <div><label className={labelCls}>DNI *</label>
            <input className={inputCls} value={data.interesadoDni} onChange={e => onChange({ interesadoDni: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Domicilio *</label>
            <input className={inputCls} value={data.interesadoDomicilio} onChange={e => onChange({ interesadoDomicilio: e.target.value })} /></div>
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={data.interesadoLocalidad} onChange={e => onChange({ interesadoLocalidad: e.target.value })} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={inputCls} value={data.interesadoProvincia} onChange={e => onChange({ interesadoProvincia: e.target.value })} /></div>
        </div>
      </div>

      {/* Vehículo */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Vehículo</p>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div><label className={labelCls}>Vehículo *</label>
            <input className={inputCls} value={data.vehiculo} onChange={e => onChange({ vehiculo: e.target.value })} /></div>
          <div><label className={labelCls}>Chasis N° *</label>
            <input className={inputCls} value={data.chasis} onChange={e => onChange({ chasis: e.target.value })} /></div>
          <div><label className={labelCls}>Acoplado N°</label>
            <input className={inputCls} value={data.acoplado} onChange={e => onChange({ acoplado: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Procedente de *</label>
            <input className={inputCls} value={data.procedenteDe} onChange={e => onChange({ procedenteDe: e.target.value })} /></div>
          <div><label className={labelCls}>Destino *</label>
            <input className={inputCls} value={data.destino} onChange={e => onChange({ destino: e.target.value })} /></div>
        </div>
      </div>

      {/* Declaración */}
      <div className="border-t pt-4">
        <label className={labelCls}>El señor declara *</label>
        <textarea className={inputCls + ' resize-none'} rows={4}
          value={data.declaracion} onChange={e => onChange({ declaracion: e.target.value })} />
      </div>

      {err2 && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err2}</p>}

      <div className="flex gap-3 pt-2">
        <button onClick={onBack} className={btnSecondary}><ChevronLeft size={15} />Atrás</button>
        <button onClick={handleNext} className={btnPrimary}>Siguiente<ChevronRight size={15} /></button>
      </div>
    </div>
  );
}

// ─── Step 3: Declaración Jurada de Productos ──────────────────────────────────
interface Step3Data {
  remitenteNombre: string;
  remitenteCuit: string;
  remitenteLocalidadCod: string;
  remitenteProvinciaCod: string;
  destinatarioNombre: string;
  destinatarioCuit: string;
  destinatarioLocalidadCod: string;
  destinatarioProvinciaCod: string;
  destinoTipo: string;
  productos: ProductoIngresado[];
  transporteEmpresa: string;
  transporteCuit: string;
  transportePatente: string;
  transporteAcoplado: string;
  transporteLicencia: string;
  emailConductor: string;
  // Detalle carga cárnica (activado desde Step 1)
  senasaNumero: string;
  telefonoChofer: string;
  destinoComercial: string;
  tipoCargaDetalle: string;
  destinoTipoCarnico: string;
}

function Step3({ data, onChange, onBack, onSubmit, cargando, esCargaCarnica, pasoLabel = 'Paso 3 de 3' }: {
  data: Step3Data;
  onChange: (d: Partial<Step3Data>) => void;
  onBack: () => void;
  onSubmit: () => void;
  cargando: boolean;
  esCargaCarnica: boolean;
  pasoLabel?: string;
}) {
  const [busqueda, setBusqueda] = useState('');
  const [mostrarBuscador, setMostrarBuscador] = useState(false);
  const [err3, setErr3] = useState('');

  const handleValidateAndSubmit = () => {
    if (!data.remitenteNombre.trim())       { setErr3('Completá el nombre del remitente.'); return; }
    if (!data.remitenteCuit.trim())          { setErr3('Completá el CUIT del remitente.'); return; }
    if (!data.remitenteLocalidadCod)         { setErr3('Seleccioná la localidad del remitente.'); return; }
    if (!data.remitenteProvinciaCod)         { setErr3('Seleccioná la provincia del remitente.'); return; }
    if (!data.destinatarioNombre.trim())     { setErr3('Completá el nombre del destinatario.'); return; }
    if (!data.destinatarioCuit.trim())       { setErr3('Completá el CUIT del destinatario.'); return; }
    if (!data.destinatarioLocalidadCod)      { setErr3('Seleccioná la localidad del destinatario.'); return; }
    if (!data.destinatarioProvinciaCod)      { setErr3('Seleccioná la provincia del destinatario.'); return; }
    if (!data.destinoTipo)                   { setErr3('Seleccioná el tipo de destino.'); return; }
    if (data.productos.length === 0)         { setErr3('Agregá al menos un producto a la declaración jurada.'); return; }
    const prodSinKg = data.productos.find(p => !p.cant_bultos || !p.kg_bulto);
    if (prodSinKg)                           { setErr3(`Completá los bultos y kg del producto "${prodSinKg.nombre}".`); return; }
    if (!data.transporteEmpresa.trim())      { setErr3('Completá la empresa de transporte.'); return; }
    if (!data.transporteCuit.trim())         { setErr3('Completá el CUIT del transportista.'); return; }
    if (!data.transportePatente.trim())      { setErr3('Completá la patente del camión.'); return; }
    if (!data.transporteLicencia.trim())     { setErr3('Completá el número de licencia de conducir.'); return; }
    if (esCargaCarnica) {
      if (!data.senasaNumero.trim())         { setErr3('Completá el N° SENASA/DTE.'); return; }
      if (!data.telefonoChofer.trim())        { setErr3('Completá el teléfono del chofer.'); return; }
      if (!data.tipoCargaDetalle.trim())     { setErr3('Completá el detalle de la carga.'); return; }
      if (!data.destinoComercial.trim())     { setErr3('Completá el destino comercial.'); return; }
      if (!data.destinoTipoCarnico)          { setErr3('Seleccioná el tipo de destino cárnico.'); return; }
    }
    setErr3('');
    onSubmit();
  };

  const productosFiltrados = PRODUCTOS_SAG.filter(p =>
    p.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    String(p.codigo).includes(busqueda)
  ).filter(p => !data.productos.find(ip => ip.codigo === p.codigo));

  const agregarProducto = (prod: typeof PRODUCTOS_SAG[0]) => {
    onChange({
      productos: [...data.productos, { codigo: prod.codigo, nombre: prod.nombre, cant_bultos: 0, kg_bulto: 0, kg_totales: 0 }],
    });
    setBusqueda('');
    setMostrarBuscador(false);
  };

  const actualizarProducto = (codigo: number, campo: keyof ProductoIngresado, valor: number) => {
    onChange({
      productos: data.productos.map(p => {
        if (p.codigo !== codigo) return p;
        const updated = { ...p, [campo]: valor };
        if (campo === 'cant_bultos' || campo === 'kg_bulto') {
          updated.kg_totales = Number((updated.cant_bultos * updated.kg_bulto).toFixed(2));
        }
        return updated;
      }),
    });
  };

  const quitarProducto = (codigo: number) => {
    onChange({ productos: data.productos.filter(p => p.codigo !== codigo) });
  };

  const totalKg = data.productos.reduce((s, p) => s + p.kg_totales, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">{pasoLabel}</p>
        <h2 className="text-base font-bold text-gray-900">Declaración Jurada de Productos Vegetales</h2>
      </div>

      {/* Remitente */}
      <div>
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Remitente</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Nombre *</label>
            <input className={inputCls} value={data.remitenteNombre} onChange={e => onChange({ remitenteNombre: e.target.value })} /></div>
          <div><label className={labelCls}>CUIT *</label>
            <input className={inputCls} value={data.remitenteCuit} onChange={e => onChange({ remitenteCuit: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Localidad *</label>
            <LocalidadSelect value={data.remitenteLocalidadCod} onChange={v => onChange({ remitenteLocalidadCod: v })} />
          </div>
          <div><label className={labelCls}>Provincia *</label>
            <select className={inputCls} value={data.remitenteProvinciaCod} onChange={e => onChange({ remitenteProvinciaCod: e.target.value })}>
              <option value="">Seleccioná provincia</option>
              {PROVINCIAS_SAG.map(p => (
                <option key={p.cod} value={p.cod}>{p.nombre}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Destinatario */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Destinatario</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Nombre *</label>
            <input className={inputCls} value={data.destinatarioNombre} onChange={e => onChange({ destinatarioNombre: e.target.value })} /></div>
          <div><label className={labelCls}>CUIT *</label>
            <input className={inputCls} value={data.destinatarioCuit} onChange={e => onChange({ destinatarioCuit: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Localidad *</label>
            <LocalidadSelect value={data.destinatarioLocalidadCod} onChange={v => onChange({ destinatarioLocalidadCod: v })} />
          </div>
          <div><label className={labelCls}>Provincia *</label>
            <select className={inputCls} value={data.destinatarioProvinciaCod} onChange={e => onChange({ destinatarioProvinciaCod: e.target.value })}>
              <option value="">Seleccioná provincia</option>
              {PROVINCIAS_SAG.map(p => (
                <option key={p.cod} value={p.cod}>{p.nombre}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls}>Tipo de destino *</label>
          <div className="flex gap-2">
            {[{ v: 'industria', l: 'Industria' }, { v: 'exportacion', l: 'Exportación' }, { v: 'transito', l: 'Tránsito' }].map(t => (
              <button key={t.v} onClick={() => onChange({ destinoTipo: t.v })}
                className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition ${
                  data.destinoTipo === t.v ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-600 hover:border-green-400'
                }`}>{t.l}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Productos */}
      <div className="border-t pt-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Productos</p>
          <button onClick={() => setMostrarBuscador(v => !v)}
            className="flex items-center gap-1 text-xs text-green-600 hover:text-green-700 font-semibold">
            <Plus size={13} />Agregar producto
          </button>
        </div>

        {mostrarBuscador && (
          <div className="mb-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
            <div className="relative mb-2">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input className="w-full pl-7 pr-3 py-1.5 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-green-500"
                placeholder="Buscar producto..." value={busqueda} onChange={e => setBusqueda(e.target.value)} autoFocus />
            </div>
            <div className="max-h-40 overflow-y-auto divide-y divide-gray-100">
              {productosFiltrados.slice(0, 20).map(p => (
                <button key={p.codigo} onClick={() => agregarProducto(p)}
                  className="w-full text-left px-2 py-1.5 text-sm hover:bg-green-50 flex items-center justify-between">
                  <span>{p.nombre}</span>
                  <span className="text-xs text-gray-400">{p.codigo}</span>
                </button>
              ))}
              {productosFiltrados.length === 0 && <p className="text-xs text-gray-400 py-2 px-2">Sin resultados</p>}
            </div>
          </div>
        )}

        {data.productos.length > 0 ? (
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-1 text-xs font-semibold text-gray-500 uppercase px-2">
              <span className="col-span-4">Producto</span>
              <span className="col-span-2 text-right">Bultos</span>
              <span className="col-span-2 text-right">Kg/bulto</span>
              <span className="col-span-3 text-right">Kg total</span>
              <span className="col-span-1"></span>
            </div>
            {data.productos.map(p => (
              <div key={p.codigo} className="grid grid-cols-12 gap-1 items-center bg-gray-50 rounded-lg px-2 py-1.5">
                <span className="col-span-4 text-sm font-medium text-gray-800 truncate">{p.nombre}</span>
                <input type="number" min="0"
                  className="col-span-2 text-right border border-gray-300 rounded px-1 py-0.5 text-sm focus:outline-none focus:ring-1 focus:ring-green-500"
                  value={p.cant_bultos || ''}
                  onChange={e => actualizarProducto(p.codigo, 'cant_bultos', Number(e.target.value))} />
                <input type="number" min="0" step="0.1"
                  className="col-span-2 text-right border border-gray-300 rounded px-1 py-0.5 text-sm focus:outline-none focus:ring-1 focus:ring-green-500"
                  value={p.kg_bulto || ''}
                  onChange={e => actualizarProducto(p.codigo, 'kg_bulto', Number(e.target.value))} />
                <span className="col-span-3 text-right text-sm font-semibold text-gray-700">{p.kg_totales.toFixed(1)} kg</span>
                <button onClick={() => quitarProducto(p.codigo)} className="col-span-1 flex justify-center text-red-400 hover:text-red-600">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <div className="flex justify-end pt-1 pr-2">
              <span className="text-sm font-bold text-gray-700">Total: {totalKg.toFixed(1)} kg</span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-gray-400 italic py-2">Agregá al menos un producto para la declaración jurada.</p>
        )}
      </div>

      {/* Transporte */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Transporte</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Empresa *</label>
            <input className={inputCls} value={data.transporteEmpresa} onChange={e => onChange({ transporteEmpresa: e.target.value })} /></div>
          <div><label className={labelCls}>CUIT transportista *</label>
            <input className={inputCls} value={data.transporteCuit} onChange={e => onChange({ transporteCuit: e.target.value })} /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Patente camión *</label>
            <input className={inputCls} value={data.transportePatente} onChange={e => onChange({ transportePatente: e.target.value.toUpperCase() })} /></div>
          <div><label className={labelCls}>Acoplado</label>
            <input className={inputCls} value={data.transporteAcoplado} onChange={e => onChange({ transporteAcoplado: e.target.value.toUpperCase() })} /></div>
          <div><label className={labelCls}>Licencia conducir *</label>
            <input className={inputCls} value={data.transporteLicencia} onChange={e => onChange({ transporteLicencia: e.target.value })} /></div>
        </div>
      </div>

      {/* Email */}
      <div className="border-t pt-4">
        <label className={labelCls}>Email del conductor (opcional)</label>
        <input className={inputCls} type="email" placeholder="conductor@ejemplo.com"
          value={data.emailConductor} onChange={e => onChange({ emailConductor: e.target.value })} />
        {!data.emailConductor && (
          <p className="text-xs text-gray-400 mt-1">
            Sin email, el conductor puede solicitar la copia en agenciacalidadsanjuan.com.ar
          </p>
        )}
      </div>

      {/* Carga cárnica — sólo si fue activada en Step 1 */}
      {esCargaCarnica && (
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-red-700 uppercase tracking-wide mb-3 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
          Carga cárnica (SENASA)
        </p>
        <div>
          <div className="space-y-3 p-4 bg-red-50 border border-red-200 rounded-lg">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>N° SENASA / DTE *</label>
                <input className={inputCls} placeholder="DT-E-0XXX-YYYYYYY"
                  value={data.senasaNumero} onChange={e => onChange({ senasaNumero: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Teléfono del chofer *</label>
                <input className={inputCls} type="tel" placeholder="264 XXX XXXX"
                  value={data.telefonoChofer} onChange={e => onChange({ telefonoChofer: e.target.value })} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Detalle de la carga *</label>
              <input className={inputCls} placeholder="Media res, cuartos, menudencias..."
                value={data.tipoCargaDetalle} onChange={e => onChange({ tipoCargaDetalle: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Destino comercial *</label>
              <input className={inputCls} placeholder="Nombre del frigorífico o carnicería"
                value={data.destinoComercial} onChange={e => onChange({ destinoComercial: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Tipo de destino *</label>
              <div className="flex gap-2">
                {[{ v: 'interno', l: 'Interno (SJ)' }, { v: 'externo', l: 'Fuera de SJ' }].map(t => (
                  <button key={t.v} type="button" onClick={() => onChange({ destinoTipoCarnico: t.v })}
                    className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition ${
                      data.destinoTipoCarnico === t.v
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'border-gray-300 text-gray-600 hover:border-red-400'
                    }`}>{t.l}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      )}

      {err3 && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err3}</p>}

      <div className="flex gap-3 pt-2">
        <button onClick={onBack} className={btnSecondary} disabled={cargando}><ChevronLeft size={15} />Atrás</button>
        <button onClick={handleValidateAndSubmit} disabled={cargando} className={btnPrimary}>
          <Check size={15} />
          {cargando ? 'Generando acta...' : 'Finalizar y generar acta'}
        </button>
      </div>
    </div>
  );
}

// ─── Pantalla de éxito ────────────────────────────────────────────────────────
function PantallaExito({
  numero, emailEnviado, onNuevo, onImprimir,
}: {
  numero: string;
  emailEnviado: boolean;
  onNuevo: () => void;
  onImprimir?: () => void;
}) {
  return (
    <div className="text-center space-y-5 py-8">
      <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
        <Check size={32} className="text-green-600" />
      </div>
      <div>
        <h2 className="text-lg font-bold text-gray-900">Acta generada</h2>
        <p className="text-2xl font-bold text-green-600 mt-1">{numero}</p>
      </div>
      {emailEnviado
        ? <p className="text-sm text-gray-600">Se envió el PDF al correo del conductor.</p>
        : <p className="text-sm text-gray-500">El conductor puede solicitar la copia en <strong>agenciacalidadsanjuan.com.ar</strong></p>
      }
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        {onImprimir && (
          <button
            onClick={onImprimir}
            className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-xl transition shadow-sm"
          >
            <Printer size={15} />
            Imprimir acta
          </button>
        )}
        <button onClick={onNuevo} className={btnPrimary + ' mx-auto sm:mx-0'}>
          <Plus size={15} />Nuevo ingreso
        </button>
      </div>
    </div>
  );
}

// ─── Mapeo barrera → localidad/departamento ──────────────────────────────────
const BARRERA_LUGAR: { key: string; localidad: string; departamento: string }[] = [
  { key: 'encon',      localidad: 'Encon',      departamento: '25 de Mayo' },
  { key: 'san carlos', localidad: 'Alto Verde',  departamento: 'Sarmiento'  },
  { key: 'vallecito',  localidad: 'Vallecito',   departamento: 'Caucete'    },
];

function resolverLugar(nombreBarrera: string) {
  const n = nombreBarrera.toLowerCase();
  return BARRERA_LUGAR.find(b => n.includes(b.key)) ?? null;
}

// ─── Acta Cárnica ─────────────────────────────────────────────────────────────
const PRODS_CARNICOS = [
  { key: 'vacuno'      as const, label: 'Vacuno'                  },
  { key: 'cerdo'       as const, label: 'Cerdo'                   },
  { key: 'galloGallina'as const, label: 'Gallo/Gallina'           },
  { key: 'subProductos'as const, label: 'Sub productos (fiambre)' },
];

function ActaCarnica({ onVolver }: { onVolver: () => void }) {
  const { barreras } = useSavean();

  const [barreraId,    setBarreraId]    = useState('');
  const [actaControl,  setActaControl]  = useState('');
  const [localidad,    setLocalidad]    = useState('');
  const [departamento, setDepartamento] = useState('');
  const [planillaId,   setPlanillaId]   = useState('');
  const [tipoVehiculo, setTipoVehiculo] = useState<'auto'|'colectivo'|'camion'|''>('');

  const [interesadoNombre,    setInteresadoNombre]    = useState('');
  const [interesadoDni,       setInteresadoDni]       = useState('');
  const [interesadoDomicilio, setInteresadoDomicilio] = useState('');
  const [interesadoLocalidad, setInteresadoLocalidad] = useState('');
  const [interesadoProvincia, setInteresadoProvincia] = useState('');

  const [vehiculo,     setVehiculo]     = useState('');
  const [chasis,       setChasis]       = useState('');
  const [acoplado,     setAcoplado]     = useState('');
  const [procedenteDe, setProcedenteDe] = useState('');
  const [destino,      setDestino]      = useState('');

  const [permisoTransito,      setPermisoTransito]      = useState('');
  const [habilitacionSenasa,   setHabilitacionSenasa]   = useState('');
  const [precintosNum,         setPrecintosNum]         = useState('');
  const [destinoComercialCarn, setDestinoComercialCarn] = useState('');
  const [colocacionPrecintos,  setColocacionPrecintos]  = useState('');
  const [productos, setProductos] = useState<Record<'vacuno'|'cerdo'|'galloGallina'|'subProductos', boolean>>(
    { vacuno: false, cerdo: false, galloGallina: false, subProductos: false }
  );

  const [cargando, setCargando] = useState(false);
  const [err,      setErr]      = useState('');
  const [exito,    setExito]    = useState<string | null>(null);

  const handleBarreraChange = async (id: string) => {
    setBarreraId(id);
    const barrera = barreras.find(b => b.id === id);
    if (!barrera) { setActaControl(''); setLocalidad(''); setDepartamento(''); return; }
    setActaControl(barrera.nombre);
    const lugar = resolverLugar(barrera.nombre);
    setLocalidad(lugar?.localidad ?? '');
    setDepartamento(lugar?.departamento ?? '');
    try {
      const res = await fetch(`${API_URL}/savean/entrada/planilla-actual?barreraId=${id}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) setPlanillaId((await res.json()).id);
    } catch {}
  };

  const buildDeclaracion = () => {
    const prods = PRODS_CARNICOS.filter(p => productos[p.key]).map(p => p.label).join(' – ');
    return [
      `El señor declara transportar según Permiso de transito Nº ${permisoTransito}`,
      `Productos o sub productos origen: ${prods}`,
      `Habilitación Senasa: ${habilitacionSenasa}`,
      `Precintos Nº ${precintosNum}`,
      `Destino comercial: ${destinoComercialCarn}`,
      `Colocación de precintos Nº ${colocacionPrecintos}`,
      `Ingresa a san juan dirigido a punto control en ruta prov 215 y punta del monte (Rawson)`,
      `Procedimiento realizado y avalado según res 22375//-085`,
    ].join('\n');
  };

  const handleSubmit = async () => {
    if (!barreraId)                      { setErr('Seleccioná una barrera.'); return; }
    if (!tipoVehiculo)                   { setErr('Seleccioná el tipo de vehículo.'); return; }
    if (!localidad.trim())               { setErr('Completá la localidad del control.'); return; }
    if (!departamento.trim())            { setErr('Completá el departamento del control.'); return; }
    if (!interesadoNombre.trim())        { setErr('Completá el nombre del interesado.'); return; }
    if (!interesadoDni.trim())           { setErr('Completá el DNI del interesado.'); return; }
    if (!interesadoDomicilio.trim())     { setErr('Completá el domicilio del interesado.'); return; }
    if (!interesadoLocalidad.trim())     { setErr('Completá la localidad del interesado.'); return; }
    if (!interesadoProvincia.trim())     { setErr('Completá la provincia del interesado.'); return; }
    if (!vehiculo.trim())                { setErr('Completá el vehículo (marca/modelo).'); return; }
    if (!chasis.trim())                  { setErr('Ingresá el Chasis N°.'); return; }
    if (!procedenteDe.trim())            { setErr('Ingresá el lugar de procedencia.'); return; }
    if (!destino.trim())                 { setErr('Completá el destino.'); return; }
    if (!permisoTransito.trim())         { setErr('Completá el N° de permiso de tránsito.'); return; }
    if (!Object.values(productos).some(Boolean)) { setErr('Seleccioná al menos un tipo de producto (vacuno, cerdo, etc.).'); return; }
    if (!habilitacionSenasa.trim())      { setErr('Completá la habilitación SENASA.'); return; }
    if (!precintosNum.trim())            { setErr('Completá los Precintos N°.'); return; }
    if (!destinoComercialCarn.trim())    { setErr('Completá el destino comercial.'); return; }
    if (!colocacionPrecintos.trim())     { setErr('Completá la colocación de precintos N°.'); return; }
    setCargando(true); setErr('');
    try {
      let entradaId = '';
      if (planillaId && procedenteDe.trim()) {
        const r = await fetch(`${API_URL}/savean/entrada/entradas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ planillaId, tipoVehiculo: tipoVehiculo || 'camion', patente: chasis, procedencia: procedenteDe, decomisoCg: null, decomisoCFruta: null }),
        });
        if (r.ok) entradaId = (await r.json()).id;
      }
      const res = await fetch(`${API_URL}/savean/entrada/ingresos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({
          entradaId: entradaId || null,
          barreraId, barreraNombre: actaControl,
          esCargaCarnica: true,
          tipoProducto: 'carnico',
          actaTipo: 'constatacion', actaControl,
          localidad, departamento, provincia: 'San Juan',
          interesadoNombre, interesadoDni, interesadoDomicilio, interesadoLocalidad, interesadoProvincia,
          vehiculo, chasis, acoplado, procedenteDe, destino,
          declaracion: buildDeclaracion(),
          remitenteNombre: '', remitenteCuit: '', remitenteLocalidadCod: '', remitenteProvinciaCod: '',
          destinatarioNombre: '', destinatarioCuit: '', destinatarioLocalidadCod: '', destinatarioProvinciaCod: '',
          destinoTipo: '', productos: [],
          transporteEmpresa: '', transporteCuit: '', transportePatente: chasis, transporteAcoplado: acoplado,
          transporteLicencia: '', emailConductor: '',
          senasaNumero: habilitacionSenasa, telefonoChofer: '',
          destinoComercial: destinoComercialCarn,
          tipoCargaDetalle: PRODS_CARNICOS.filter(p => productos[p.key]).map(p => p.label).join(', '),
          destinoTipoCarnico: 'interno',
        }),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || 'Error al crear el ingreso.'); return; }
      setExito(data.numero);
    } catch { setErr('Error de conexión.'); }
    finally { setCargando(false); }
  };

  if (exito) return <PantallaExito numero={exito} emailEnviado={false} onNuevo={onVolver} />;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-red-500 font-semibold uppercase tracking-wide mb-0.5">Constatación · Producto Cárnico</p>
        <h2 className="text-base font-bold text-gray-900">Acta Fitozoosanitaria</h2>
        <p className="text-xs text-gray-500 mt-0.5">El vehículo se registrará automáticamente en la planilla de control</p>
      </div>

      {/* Control = barrera */}
      <div>
        <label className={labelCls}>Control *</label>
        <select className={inputCls} value={barreraId} onChange={e => handleBarreraChange(e.target.value)}>
          <option value="">Seleccioná una barrera</option>
          {barreras.filter(b => b.activa).map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
      </div>

      {/* Tipo de vehículo */}
      <div>
        <label className={labelCls}>Tipo de vehículo *</label>
        <div className="grid grid-cols-3 gap-2">
          {(['auto', 'colectivo', 'camion'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTipoVehiculo(t)}
              className={`py-2.5 rounded-lg border text-sm font-semibold transition ${
                tipoVehiculo === t ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-600 hover:border-green-400'
              }`}>
              {t === 'auto' ? 'Auto' : t === 'colectivo' ? 'Colectivo' : 'Camión'}
            </button>
          ))}
        </div>
      </div>

      {/* Lugar del control */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Lugar del control</p>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={localidad} onChange={e => setLocalidad(e.target.value)} /></div>
          <div><label className={labelCls}>Departamento *</label>
            <input className={inputCls} value={departamento} onChange={e => setDepartamento(e.target.value)} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={`${inputCls} bg-gray-50 text-gray-500 cursor-not-allowed`} value="San Juan" readOnly /></div>
        </div>
      </div>

      {/* Interesado */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Interesado</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Nombre completo *</label>
            <input className={inputCls} value={interesadoNombre} onChange={e => setInteresadoNombre(e.target.value)} /></div>
          <div><label className={labelCls}>DNI *</label>
            <input className={inputCls} value={interesadoDni} onChange={e => setInteresadoDni(e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Domicilio *</label>
            <input className={inputCls} value={interesadoDomicilio} onChange={e => setInteresadoDomicilio(e.target.value)} /></div>
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={interesadoLocalidad} onChange={e => setInteresadoLocalidad(e.target.value)} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={inputCls} value={interesadoProvincia} onChange={e => setInteresadoProvincia(e.target.value)} /></div>
        </div>
      </div>

      {/* Vehículo */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Vehículo</p>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div><label className={labelCls}>Vehículo *</label>
            <input className={inputCls} value={vehiculo} onChange={e => setVehiculo(e.target.value)} /></div>
          <div><label className={labelCls}>Chasis N° *</label>
            <input className={inputCls} value={chasis} onChange={e => setChasis(e.target.value.toUpperCase())} /></div>
          <div><label className={labelCls}>Acoplado N°</label>
            <input className={inputCls} value={acoplado} onChange={e => setAcoplado(e.target.value.toUpperCase())} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Procedente de *</label>
            <input className={inputCls} value={procedenteDe} onChange={e => setProcedenteDe(e.target.value)} /></div>
          <div><label className={labelCls}>Destino *</label>
            <input className={inputCls} value={destino} onChange={e => setDestino(e.target.value)} /></div>
        </div>
      </div>

      {/* Declaración cárnica estructurada */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">El señor declara</p>
        <div className="space-y-3 bg-gray-50 border border-gray-200 rounded-lg p-4 text-sm text-gray-700">

          <div className="flex items-baseline gap-1 flex-wrap">
            <span>El señor declara transportar según Permiso de tránsito N°</span>
            <input
              className="border-b border-gray-400 bg-transparent w-32 focus:outline-none focus:border-green-500"
              value={permisoTransito} onChange={e => setPermisoTransito(e.target.value)}
            />
          </div>

          <div>
            <p className="mb-2">Productos o sub productos origen:</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 pl-2">
              {PRODS_CARNICOS.map(p => (
                <label key={p.key} className="flex items-center gap-2 cursor-pointer select-none">
                  <input type="checkbox"
                    checked={productos[p.key]}
                    onChange={e => setProductos(prev => ({ ...prev, [p.key]: e.target.checked }))}
                    className="w-4 h-4 accent-red-600"
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-baseline gap-1 flex-wrap">
            <span>Habilitación SENASA:</span>
            <input
              className="border-b border-gray-400 bg-transparent w-44 focus:outline-none focus:border-green-500"
              value={habilitacionSenasa} onChange={e => setHabilitacionSenasa(e.target.value)}
            />
          </div>

          <div className="flex items-baseline gap-1 flex-wrap">
            <span>Precintos N°</span>
            <input
              className="border-b border-gray-400 bg-transparent w-32 focus:outline-none focus:border-green-500"
              value={precintosNum} onChange={e => setPrecintosNum(e.target.value)}
            />
          </div>

          <div className="flex items-baseline gap-1 flex-wrap">
            <span>Destino comercial:</span>
            <input
              className="border-b border-gray-400 bg-transparent w-44 focus:outline-none focus:border-green-500"
              value={destinoComercialCarn} onChange={e => setDestinoComercialCarn(e.target.value)}
            />
          </div>

          <div className="flex items-baseline gap-1 flex-wrap">
            <span>Colocación de precintos N°</span>
            <input
              className="border-b border-gray-400 bg-transparent w-32 focus:outline-none focus:border-green-500"
              value={colocacionPrecintos} onChange={e => setColocacionPrecintos(e.target.value)}
            />
          </div>

          <p className="text-xs text-gray-500 italic">
            Ingresa a san juan dirigido a punto control en ruta prov 215 y punta del monte (Rawson)
          </p>
          <p className="text-xs text-gray-500 italic">
            Procedimiento realizado y avalado según res 22375//-085
          </p>
        </div>
      </div>

      {err && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</p>}

      <div className="flex gap-3 pt-2">
        <button onClick={onVolver} className={btnSecondary}><ChevronLeft size={15} />Cancelar</button>
        <button onClick={handleSubmit} disabled={cargando} className={btnPrimary}>
          <Check size={15} />{cargando ? 'Generando acta...' : 'Finalizar y generar acta'}
        </button>
      </div>
    </div>
  );
}

// ─── Acta Vegetal ─────────────────────────────────────────────────────────────
function ActaVegetal({ onVolver }: { onVolver: () => void }) {
  const { barreras } = useSavean();

  const [barreraId,    setBarreraId]    = useState('');
  const [actaControl,  setActaControl]  = useState('');
  const [localidad,    setLocalidad]    = useState('');
  const [departamento, setDepartamento] = useState('');
  const [planillaId,   setPlanillaId]   = useState('');
  const [tipoVehiculo, setTipoVehiculo] = useState<'auto'|'colectivo'|'camion'|''>('');

  const [interesadoNombre,    setInteresadoNombre]    = useState('');
  const [interesadoDni,       setInteresadoDni]       = useState('');
  const [interesadoDomicilio, setInteresadoDomicilio] = useState('');
  const [interesadoLocalidad, setInteresadoLocalidad] = useState('');
  const [interesadoProvincia, setInteresadoProvincia] = useState('');

  const [vehiculo,     setVehiculo]     = useState('');
  const [chasis,       setChasis]       = useState('');
  const [acoplado,     setAcoplado]     = useState('');
  const [procedenteDe, setProcedenteDe] = useState('');
  const [destino,      setDestino]      = useState('');

  const [declaracion, setDeclaracion] = useState('');

  // Decomiso
  const [decomiso,            setDecomiso]            = useState(false);
  const [decomMarca,          setDecomMarca]          = useState('');
  const [decomDominio,        setDecomDominio]        = useState('');
  const [decomCantidad,       setDecomCantidad]       = useState('');
  const [decomProductoHosp,   setDecomProductoHosp]   = useState('');

  const [paso,     setPaso]     = useState<'acta' | 'ddjj'>('acta');
  const [cargando, setCargando] = useState(false);
  const [err,      setErr]      = useState('');
  const [exito,    setExito]    = useState<string | null>(null);

  const [step3, setStep3] = useState<Step3Data>({
    remitenteNombre: '', remitenteCuit: '', remitenteLocalidadCod: '', remitenteProvinciaCod: '',
    destinatarioNombre: '', destinatarioCuit: '', destinatarioLocalidadCod: '', destinatarioProvinciaCod: '',
    destinoTipo: '', productos: [],
    transporteEmpresa: '', transporteCuit: '', transportePatente: '', transporteAcoplado: '', transporteLicencia: '',
    emailConductor: '',
    senasaNumero: '', telefonoChofer: '', destinoComercial: '', tipoCargaDetalle: '', destinoTipoCarnico: '',
  });

  const handleBarreraChange = async (id: string) => {
    setBarreraId(id);
    const barrera = barreras.find(b => b.id === id);
    if (!barrera) { setActaControl(''); setLocalidad(''); setDepartamento(''); return; }
    setActaControl(barrera.nombre);
    const lugar = resolverLugar(barrera.nombre);
    setLocalidad(lugar?.localidad ?? '');
    setDepartamento(lugar?.departamento ?? '');
    try {
      const res = await fetch(`${API_URL}/savean/entrada/planilla-actual?barreraId=${id}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) setPlanillaId((await res.json()).id);
    } catch {}
  };

  const handleChasisChange = (val: string) => {
    setChasis(val.toUpperCase());
    if (!decomDominio) setDecomDominio(val.toUpperCase());
  };

  const handleSiguiente = () => {
    if (!barreraId)                      { setErr('Seleccioná una barrera.'); return; }
    if (!tipoVehiculo)                   { setErr('Seleccioná el tipo de vehículo.'); return; }
    if (!localidad.trim())               { setErr('Completá la localidad del control.'); return; }
    if (!departamento.trim())            { setErr('Completá el departamento del control.'); return; }
    if (!interesadoNombre.trim())        { setErr('Completá el nombre del interesado.'); return; }
    if (!interesadoDni.trim())           { setErr('Completá el DNI del interesado.'); return; }
    if (!interesadoDomicilio.trim())     { setErr('Completá el domicilio del interesado.'); return; }
    if (!interesadoLocalidad.trim())     { setErr('Completá la localidad del interesado.'); return; }
    if (!interesadoProvincia.trim())     { setErr('Completá la provincia del interesado.'); return; }
    if (!vehiculo.trim())                { setErr('Completá el vehículo (marca/modelo).'); return; }
    if (!chasis.trim())                  { setErr('Ingresá el Chasis N°.'); return; }
    if (!procedenteDe.trim())            { setErr('Completá la procedencia.'); return; }
    if (!destino.trim())                 { setErr('Completá el destino.'); return; }
    if (!declaracion.trim())             { setErr('Completá la declaración del señor.'); return; }
    if (decomiso) {
      if (!decomMarca.trim())            { setErr('Completá la marca del vehículo en el decomiso.'); return; }
      if (!decomDominio.trim())          { setErr('Completá el dominio en el decomiso.'); return; }
      if (!decomCantidad.trim())         { setErr('Completá la cantidad decomisada.'); return; }
      if (!decomProductoHosp.trim())     { setErr('Completá el producto hospedero en el decomiso.'); return; }
    }
    setErr('');
    setPaso('ddjj');
  };

  const buildDecomText = () =>
    `En la hora antes mencionada al encabezado se presenta en el puesto vehiculo marca ${decomMarca} dominio ${decomDominio} que al realizar la inspección ocular y entrevista al conductor y pasajeros se logra constatar la cantidad de ${decomCantidad} de producto hospedero ${decomProductoHosp}, informando a los pasajeros del procedimiento y motivos dando consentimiento se procede al decomiso y posterior destrucción de lo incautado en presencia de los mismo.\nProcedimiento avalado según res 237/2026 – 472/2014 (art3-66-68) -- res515. Y demás que complmentan dicho procedimiento.`;

  const buildDeclaracionFinal = () =>
    decomiso ? `${declaracion}\n\n${buildDecomText()}` : declaracion;

  const handleSubmit = async () => {
    setCargando(true); setErr('');
    try {
      let entradaId = '';
      if (planillaId && chasis.trim() && procedenteDe.trim()) {
        const r = await fetch(`${API_URL}/savean/entrada/entradas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ planillaId, tipoVehiculo: tipoVehiculo || 'camion', patente: chasis, procedencia: procedenteDe, decomisoCg: null, decomisoCFruta: null }),
        });
        if (r.ok) entradaId = (await r.json()).id;
      }
      const res = await fetch(`${API_URL}/savean/entrada/ingresos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({
          entradaId: entradaId || null,
          barreraId, barreraNombre: actaControl,
          esCargaCarnica: false,
          tipoProducto: 'vegetal',
          actaTipo: decomiso ? 'decomiso' : 'constatacion',
          actaControl, localidad, departamento, provincia: 'San Juan',
          interesadoNombre, interesadoDni, interesadoDomicilio, interesadoLocalidad, interesadoProvincia,
          vehiculo, chasis, acoplado, procedenteDe, destino,
          declaracion: buildDeclaracionFinal(),
          ...step3,
          transportePatente: step3.transportePatente || chasis,
          transporteAcoplado: step3.transporteAcoplado || acoplado,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || 'Error al crear el ingreso.'); return; }
      setExito(data.numero);
    } catch { setErr('Error de conexión.'); }
    finally { setCargando(false); }
  };

  if (exito) return <PantallaExito numero={exito} emailEnviado={Boolean(step3.emailConductor)} onNuevo={onVolver} />;

  if (paso === 'ddjj') return (
    <Step3
      data={step3} onChange={d => setStep3(p => ({ ...p, ...d }))}
      onBack={() => setPaso('acta')} onSubmit={handleSubmit}
      cargando={cargando} esCargaCarnica={false}
      pasoLabel="Paso 2 de 2 · Producto Vegetal"
    />
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-emerald-600 font-semibold uppercase tracking-wide mb-0.5">Paso 1 de 2 · Producto Vegetal</p>
        <h2 className="text-base font-bold text-gray-900">Acta Fitozoosanitaria</h2>
        <p className="text-xs text-gray-500 mt-0.5">El vehículo se registrará automáticamente en la planilla de control</p>
      </div>

      {/* Control = barrera */}
      <div>
        <label className={labelCls}>Control *</label>
        <select className={inputCls} value={barreraId} onChange={e => handleBarreraChange(e.target.value)}>
          <option value="">Seleccioná una barrera</option>
          {barreras.filter(b => b.activa).map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
      </div>

      {/* Tipo de vehículo */}
      <div>
        <label className={labelCls}>Tipo de vehículo *</label>
        <div className="grid grid-cols-3 gap-2">
          {(['auto', 'colectivo', 'camion'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTipoVehiculo(t)}
              className={`py-2.5 rounded-lg border text-sm font-semibold transition ${
                tipoVehiculo === t ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-600 hover:border-green-400'
              }`}>
              {t === 'auto' ? 'Auto' : t === 'colectivo' ? 'Colectivo' : 'Camión'}
            </button>
          ))}
        </div>
      </div>

      {/* Lugar del control */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Lugar del control</p>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={localidad} onChange={e => setLocalidad(e.target.value)} /></div>
          <div><label className={labelCls}>Departamento *</label>
            <input className={inputCls} value={departamento} onChange={e => setDepartamento(e.target.value)} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={`${inputCls} bg-gray-50 text-gray-500 cursor-not-allowed`} value="San Juan" readOnly /></div>
        </div>
      </div>

      {/* Interesado */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Interesado</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Nombre completo *</label>
            <input className={inputCls} value={interesadoNombre} onChange={e => setInteresadoNombre(e.target.value)} /></div>
          <div><label className={labelCls}>DNI *</label>
            <input className={inputCls} value={interesadoDni} onChange={e => setInteresadoDni(e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Domicilio *</label>
            <input className={inputCls} value={interesadoDomicilio} onChange={e => setInteresadoDomicilio(e.target.value)} /></div>
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={interesadoLocalidad} onChange={e => setInteresadoLocalidad(e.target.value)} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={inputCls} value={interesadoProvincia} onChange={e => setInteresadoProvincia(e.target.value)} /></div>
        </div>
      </div>

      {/* Vehículo */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Vehículo</p>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div><label className={labelCls}>Vehículo *</label>
            <input className={inputCls} value={vehiculo} onChange={e => setVehiculo(e.target.value)} /></div>
          <div><label className={labelCls}>Chasis N° *</label>
            <input className={inputCls} value={chasis} onChange={e => handleChasisChange(e.target.value)} /></div>
          <div><label className={labelCls}>Acoplado N°</label>
            <input className={inputCls} value={acoplado} onChange={e => setAcoplado(e.target.value.toUpperCase())} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Procedente de *</label>
            <input className={inputCls} value={procedenteDe} onChange={e => setProcedenteDe(e.target.value)} /></div>
          <div><label className={labelCls}>Destino *</label>
            <input className={inputCls} value={destino} onChange={e => setDestino(e.target.value)} /></div>
        </div>
      </div>

      {/* El señor declara — texto libre */}
      <div className="border-t pt-4">
        <label className={labelCls}>El señor declara *</label>
        <textarea
          className={`${inputCls} resize-none`}
          rows={4}
          value={declaracion}
          onChange={e => setDeclaracion(e.target.value)}
          placeholder="Escribí la declaración..."
        />
      </div>

      {/* Botón Decomiso */}
      <div>
        <button
          type="button"
          onClick={() => setDecomiso(v => !v)}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 font-semibold text-sm transition ${
            decomiso
              ? 'bg-amber-500 border-amber-500 text-white'
              : 'border-amber-400 text-amber-600 hover:bg-amber-50'
          }`}
        >
          {decomiso ? '✓ Decomiso activado' : '+ Decomiso'}
        </button>

        {decomiso && (
          <div className="mt-3 bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3 text-sm text-gray-700">
            <p className="text-xs font-bold text-amber-700 uppercase tracking-wide mb-1">Texto de decomiso</p>

            <p className="leading-relaxed">
              En la hora antes mencionada al encabezado se presenta en el puesto vehiculo marca{' '}
              <input
                className="border-b border-gray-400 bg-transparent w-32 focus:outline-none focus:border-amber-500"
                value={decomMarca} onChange={e => setDecomMarca(e.target.value)}
              />
              {' '}dominio{' '}
              <input
                className="border-b border-gray-400 bg-transparent w-28 focus:outline-none focus:border-amber-500"
                value={decomDominio} onChange={e => setDecomDominio(e.target.value.toUpperCase())}
              />
              {' '}que al realizar la inspección ocular y entrevista al conductor y pasajeros se logra constatar la cantidad de{' '}
              <input
                className="border-b border-gray-400 bg-transparent w-20 focus:outline-none focus:border-amber-500"
                value={decomCantidad} onChange={e => setDecomCantidad(e.target.value)}
              />
              {' '}de producto hospedero{' '}
              <input
                className="border-b border-gray-400 bg-transparent w-36 focus:outline-none focus:border-amber-500"
                value={decomProductoHosp} onChange={e => setDecomProductoHosp(e.target.value)}
              />
              , informando a los pasajeros del procedimiento y motivos dando consentimiento se procede al decomiso y posterior destrucción de lo incautado en presencia de los mismo.
            </p>
            <p className="text-xs text-gray-500 italic">
              Procedimiento avalado según res 237/2026 – 472/2014 (art3-66-68) -- res515. Y demás que complmentan dicho procedimiento.
            </p>
          </div>
        )}
      </div>

      {err && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</p>}

      <div className="flex gap-3 pt-2">
        <button onClick={onVolver} className={btnSecondary}><ChevronLeft size={15} />Cancelar</button>
        <button onClick={handleSiguiente} className={btnPrimary}>
          Siguiente <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

// ─── Acta No Pagó ─────────────────────────────────────────────────────────────
function ActaNoPago({ onVolver }: { onVolver: () => void }) {
  const { barreras } = useSavean();

  const [barreraId,    setBarreraId]    = useState('');
  const [actaControl,  setActaControl]  = useState('');
  const [localidad,    setLocalidad]    = useState('');
  const [departamento, setDepartamento] = useState('');
  const [planillaId,   setPlanillaId]   = useState('');
  const [tipoVehiculo, setTipoVehiculo] = useState<'auto'|'colectivo'|'camion'|''>('');

  const [interesadoNombre,    setInteresadoNombre]    = useState('');
  const [interesadoDni,       setInteresadoDni]       = useState('');
  const [interesadoDomicilio, setInteresadoDomicilio] = useState('');
  const [interesadoLocalidad, setInteresadoLocalidad] = useState('');
  const [interesadoProvincia, setInteresadoProvincia] = useState('');

  const [vehiculo,     setVehiculo]     = useState('');
  const [chasis,       setChasis]       = useState('');
  const [acoplado,     setAcoplado]     = useState('');
  const [procedenteDe, setProcedenteDe] = useState('');
  const [destino,      setDestino]      = useState('');

  const [monto,       setMonto]       = useState('');
  const [chofer,      setChofer]      = useState('');
  const [emailChofer, setEmailChofer] = useState('');

  const [cargando, setCargando] = useState(false);
  const [err,      setErr]      = useState('');
  const [exito,    setExito]    = useState<string | null>(null);

  const handleBarreraChange = async (id: string) => {
    setBarreraId(id);
    const barrera = barreras.find(b => b.id === id);
    if (!barrera) { setActaControl(''); setLocalidad(''); setDepartamento(''); return; }
    setActaControl(barrera.nombre);
    const lugar = resolverLugar(barrera.nombre);
    setLocalidad(lugar?.localidad ?? '');
    setDepartamento(lugar?.departamento ?? '');
    try {
      const res = await fetch(`${API_URL}/savean/entrada/planilla-actual?barreraId=${id}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) setPlanillaId((await res.json()).id);
    } catch {}
  };

  const buildDeclaracion = (numeroActa = '') =>
    `No abonar arancel correspondiente a la desinseccion según res 11028/25 de valor $${monto}, se podra abonar en barreras fitosanitarias (encon, vallecito, san carlos), o agencia calidad san juan (25 de mayo 577 e).\nSe entrega copia al sr chofer ${chofer} ${numeroActa} quedando notificado a su parecer y el transporte.`;

  const handleSubmit = async () => {
    if (!barreraId)                      { setErr('Seleccioná una barrera.'); return; }
    if (!tipoVehiculo)                   { setErr('Seleccioná el tipo de vehículo.'); return; }
    if (!localidad.trim())               { setErr('Completá la localidad del control.'); return; }
    if (!departamento.trim())            { setErr('Completá el departamento del control.'); return; }
    if (!interesadoNombre.trim())        { setErr('Completá el nombre del interesado.'); return; }
    if (!interesadoDni.trim())           { setErr('Completá el DNI del interesado.'); return; }
    if (!interesadoDomicilio.trim())     { setErr('Completá el domicilio del interesado.'); return; }
    if (!interesadoLocalidad.trim())     { setErr('Completá la localidad del interesado.'); return; }
    if (!interesadoProvincia.trim())     { setErr('Completá la provincia del interesado.'); return; }
    if (!vehiculo.trim())                { setErr('Completá el vehículo (marca/modelo).'); return; }
    if (!chasis.trim())                  { setErr('Ingresá el Chasis N°.'); return; }
    if (!procedenteDe.trim())            { setErr('Completá la procedencia.'); return; }
    if (!destino.trim())                 { setErr('Completá el destino.'); return; }
    if (!monto.trim())                   { setErr('Completá el monto del arancel.'); return; }
    const montoNum = parseFloat(monto);
    if (isNaN(montoNum) || montoNum < 1000 || montoNum > 30000) { setErr('El monto debe estar entre $1.000 y $30.000.'); return; }
    if (!chofer.trim())                  { setErr('Completá el nombre del chofer.'); return; }
    setCargando(true); setErr('');
    try {
      let entradaId = '';
      if (planillaId && chasis.trim() && procedenteDe.trim()) {
        const r = await fetch(`${API_URL}/savean/entrada/entradas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ planillaId, tipoVehiculo: tipoVehiculo || 'camion', patente: chasis, procedencia: procedenteDe, decomisoCg: null, decomisoCFruta: null }),
        });
        if (r.ok) entradaId = (await r.json()).id;
      }
      const res = await fetch(`${API_URL}/savean/entrada/ingresos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({
          entradaId: entradaId || null,
          barreraId, barreraNombre: actaControl,
          esCargaCarnica: false,
          noPago: true,
          montoNoPago: parseFloat(monto) || null,
          actaTipo: 'constatacion', actaControl,
          localidad, departamento, provincia: 'San Juan',
          interesadoNombre, interesadoDni, interesadoDomicilio, interesadoLocalidad, interesadoProvincia,
          vehiculo, chasis, acoplado, procedenteDe, destino,
          declaracion: buildDeclaracion(),
          remitenteNombre: '', remitenteCuit: '', remitenteLocalidadCod: '', remitenteProvinciaCod: '',
          destinatarioNombre: '', destinatarioCuit: '', destinatarioLocalidadCod: '', destinatarioProvinciaCod: '',
          destinoTipo: '', productos: [],
          transporteEmpresa: '', transporteCuit: '', transportePatente: chasis, transporteAcoplado: acoplado,
          transporteLicencia: '', emailConductor: emailChofer.trim() || null,
          senasaNumero: '', telefonoChofer: '', destinoComercial: '', tipoCargaDetalle: '', destinoTipoCarnico: '',
        }),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || 'Error al crear el ingreso.'); return; }
      setExito(data.numero);
    } catch { setErr('Error de conexión.'); }
    finally { setCargando(false); }
  };

  const imprimirActa = () => {
    if (!exito) return;
    const fechaHora = new Date().toLocaleString('es-AR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

    const copiaHtml = (titulo: string) => `
      <div class="copia">
        <div class="header">
          <div class="header-left">
            <div class="org">AGENCIA DE CALIDAD SAN JUAN</div>
            <div class="sistema">Sistema SAVEAN — Control Fitozoosanitario</div>
          </div>
          <div class="header-right">
            <div class="acta-label">ACTA N°</div>
            <div class="acta-num">${exito}</div>
          </div>
        </div>
        <div class="titulo">ACTA DE CONSTATACIÓN — NO PAGO DE ARANCEL FITOSANITARIO</div>
        <div class="copy-label">${titulo}</div>

        <div class="grid2">
          <div class="campo"><span class="lbl">Fecha y hora</span><span class="val">${fechaHora}</span></div>
          <div class="campo"><span class="lbl">Puesto de control</span><span class="val">${actaControl}</span></div>
          <div class="campo"><span class="lbl">Localidad</span><span class="val">${localidad}, ${departamento}, San Juan</span></div>
          <div class="campo"><span class="lbl">Tipo de vehículo</span><span class="val">${tipoVehiculo === 'camion' ? 'Camión' : tipoVehiculo === 'colectivo' ? 'Colectivo' : 'Auto'}</span></div>
        </div>

        <div class="seccion">DATOS DEL INTERESADO</div>
        <div class="grid2">
          <div class="campo"><span class="lbl">Apellido y nombre</span><span class="val">${interesadoNombre}</span></div>
          <div class="campo"><span class="lbl">DNI</span><span class="val">${interesadoDni}</span></div>
          <div class="campo"><span class="lbl">Domicilio</span><span class="val">${interesadoDomicilio}</span></div>
          <div class="campo"><span class="lbl">Localidad</span><span class="val">${interesadoLocalidad}, ${interesadoProvincia}</span></div>
        </div>

        <div class="seccion">DATOS DEL VEHÍCULO</div>
        <div class="grid3">
          <div class="campo"><span class="lbl">Vehículo</span><span class="val">${vehiculo}</span></div>
          <div class="campo"><span class="lbl">Chasis N°</span><span class="val">${chasis}</span></div>
          <div class="campo"><span class="lbl">Acoplado</span><span class="val">${acoplado || '—'}</span></div>
          <div class="campo"><span class="lbl">Procedente de</span><span class="val">${procedenteDe}</span></div>
          <div class="campo"><span class="lbl">Destino</span><span class="val">${destino}</span></div>
          <div class="campo"><span class="lbl">Chofer</span><span class="val">${chofer}</span></div>
        </div>

        <div class="declaracion">
          <div class="seccion" style="margin-bottom:6px">DECLARACIÓN</div>
          <p>${buildDeclaracion(exito).replace(/\n/g, '<br/>')}</p>
        </div>

        <div class="monto-box">
          <span class="monto-lbl">MONTO ADEUDADO</span>
          <span class="monto-val">$ ${Number(monto).toLocaleString('es-AR')}</span>
          <span class="monto-res">Res. 11028/25</span>
        </div>

        <div class="firmas">
          <div class="firma"><div class="firma-line"></div><div class="firma-label">Firma del Inspector</div></div>
          <div class="firma"><div class="firma-line"></div><div class="firma-label">Firma y aclaración del Interesado</div></div>
          <div class="firma"><div class="firma-line"></div><div class="firma-label">Aclaración del Inspector</div></div>
        </div>
      </div>`;

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <title>Acta No Pago ${exito}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 10px; color: #111; background: #fff; }
    .copia { padding: 14px 18px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; }
    .org { font-size: 13px; font-weight: 800; color: #1a1a1a; letter-spacing: .02em; }
    .sistema { font-size: 9px; color: #555; margin-top: 2px; }
    .header-right { text-align: right; }
    .acta-label { font-size: 8px; color: #888; text-transform: uppercase; letter-spacing: .08em; }
    .acta-num { font-size: 20px; font-weight: 900; color: #c2410c; letter-spacing: .05em; }
    .titulo { text-align: center; font-size: 10.5px; font-weight: 700; text-transform: uppercase;
              letter-spacing: .04em; border-top: 2px solid #c2410c; border-bottom: 1px solid #e5e7eb;
              padding: 5px 0; margin-bottom: 6px; }
    .copy-label { text-align: center; font-size: 8px; color: #888; font-style: italic; margin-bottom: 8px; }
    .seccion { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em;
               color: #374151; background: #f3f4f6; padding: 3px 6px; margin: 8px 0 4px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; padding: 0 4px; }
    .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px 10px; padding: 0 4px; }
    .campo { display: flex; flex-direction: column; }
    .lbl { font-size: 7.5px; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; }
    .val { font-size: 10px; font-weight: 600; color: #111; border-bottom: 1px solid #d1d5db;
           padding-bottom: 1px; min-height: 14px; }
    .declaracion { background: #fff7ed; border: 1px solid #fed7aa; border-radius: 5px;
                   padding: 8px 10px; margin: 8px 4px 0; font-size: 9.5px; line-height: 1.5; }
    .monto-box { display: flex; align-items: center; gap: 10px; margin: 10px 4px 0;
                 background: #fef2f2; border: 2px solid #fca5a5; border-radius: 6px;
                 padding: 8px 14px; }
    .monto-lbl { font-size: 8px; font-weight: 700; text-transform: uppercase; color: #991b1b; flex: 1; }
    .monto-val { font-size: 20px; font-weight: 900; color: #dc2626; }
    .monto-res { font-size: 8px; color: #9ca3af; }
    .firmas { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 0 20px;
              margin: 16px 4px 8px; }
    .firma { text-align: center; }
    .firma-line { border-bottom: 1px solid #374151; height: 32px; margin-bottom: 4px; }
    .firma-label { font-size: 8px; color: #6b7280; }
    .separador { border: none; border-top: 2px dashed #9ca3af; margin: 2px 10px; }
    @media print {
      @page { size: A4; margin: 8mm 10mm; }
    }
  </style>
</head>
<body>
  ${copiaHtml('COPIA INSPECTOR')}
  <hr class="separador"/>
  ${copiaHtml('COPIA INTERESADO')}
  <script>window.onload = function() { window.print(); }<\/script>
</body>
</html>`;

    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(html);
    w.document.close();
  };

  if (exito) return <PantallaExito numero={exito} emailEnviado={Boolean(emailChofer.trim())} onNuevo={onVolver} onImprimir={imprimirActa} />;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-orange-500 font-semibold uppercase tracking-wide mb-0.5">Constatación · No Pagó</p>
        <h2 className="text-base font-bold text-gray-900">Acta Fitozoosanitaria</h2>
        <p className="text-xs text-gray-500 mt-0.5">El vehículo se registrará automáticamente en la planilla de control</p>
      </div>

      {/* Control = barrera */}
      <div>
        <label className={labelCls}>Control *</label>
        <select className={inputCls} value={barreraId} onChange={e => handleBarreraChange(e.target.value)}>
          <option value="">Seleccioná una barrera</option>
          {barreras.filter(b => b.activa).map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
      </div>

      {/* Tipo de vehículo */}
      <div>
        <label className={labelCls}>Tipo de vehículo *</label>
        <div className="grid grid-cols-3 gap-2">
          {(['auto', 'colectivo', 'camion'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTipoVehiculo(t)}
              className={`py-2.5 rounded-lg border text-sm font-semibold transition ${
                tipoVehiculo === t ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-600 hover:border-green-400'
              }`}>
              {t === 'auto' ? 'Auto' : t === 'colectivo' ? 'Colectivo' : 'Camión'}
            </button>
          ))}
        </div>
      </div>

      {/* Lugar del control */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Lugar del control</p>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={localidad} onChange={e => setLocalidad(e.target.value)} /></div>
          <div><label className={labelCls}>Departamento *</label>
            <input className={inputCls} value={departamento} onChange={e => setDepartamento(e.target.value)} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={`${inputCls} bg-gray-50 text-gray-500 cursor-not-allowed`} value="San Juan" readOnly /></div>
        </div>
      </div>

      {/* Interesado */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Interesado</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div><label className={labelCls}>Nombre completo *</label>
            <input className={inputCls} value={interesadoNombre} onChange={e => setInteresadoNombre(e.target.value)} /></div>
          <div><label className={labelCls}>DNI *</label>
            <input className={inputCls} value={interesadoDni} onChange={e => setInteresadoDni(e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls}>Domicilio *</label>
            <input className={inputCls} value={interesadoDomicilio} onChange={e => setInteresadoDomicilio(e.target.value)} /></div>
          <div><label className={labelCls}>Localidad *</label>
            <input className={inputCls} value={interesadoLocalidad} onChange={e => setInteresadoLocalidad(e.target.value)} /></div>
          <div><label className={labelCls}>Provincia *</label>
            <input className={inputCls} value={interesadoProvincia} onChange={e => setInteresadoProvincia(e.target.value)} /></div>
        </div>
      </div>

      {/* Vehículo */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">Vehículo</p>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div><label className={labelCls}>Vehículo *</label>
            <input className={inputCls} value={vehiculo} onChange={e => setVehiculo(e.target.value)} /></div>
          <div><label className={labelCls}>Chasis N° *</label>
            <input className={inputCls} value={chasis} onChange={e => setChasis(e.target.value.toUpperCase())} /></div>
          <div><label className={labelCls}>Acoplado N°</label>
            <input className={inputCls} value={acoplado} onChange={e => setAcoplado(e.target.value.toUpperCase())} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls}>Procedente de *</label>
            <input className={inputCls} value={procedenteDe} onChange={e => setProcedenteDe(e.target.value)} /></div>
          <div><label className={labelCls}>Destino *</label>
            <input className={inputCls} value={destino} onChange={e => setDestino(e.target.value)} /></div>
        </div>
      </div>

      {/* El señor declara — texto pre-armado */}
      <div className="border-t pt-4">
        <p className="text-xs font-bold text-gray-700 mb-3 uppercase tracking-wide">El señor declara</p>
        <div className="space-y-3 bg-orange-50 border border-orange-200 rounded-lg p-4 text-sm text-gray-700">
          <div className="flex items-baseline gap-1 flex-wrap">
            <span>No abonar arancel correspondiente a la desinsección según res 11028/25 de valor $</span>
            <input
              type="number"
              min={1000}
              max={30000}
              className={`border-b bg-transparent w-28 focus:outline-none ${
                monto && (parseFloat(monto) < 1000 || parseFloat(monto) > 30000)
                  ? 'border-red-500 text-red-600'
                  : 'border-gray-400 focus:border-orange-500'
              }`}
              placeholder="1000–30000"
              value={monto} onChange={e => setMonto(e.target.value)}
            />
            {monto && (parseFloat(monto) < 1000 || parseFloat(monto) > 30000) && (
              <span className="text-xs text-red-600 font-semibold">— debe estar entre $1.000 y $30.000</span>
            )}
            <span>, se podrá abonar en barreras fitosanitarias (encon, vallecito, san carlos), o agencia calidad san juan (25 de mayo 577 e).</span>
          </div>
          <div className="flex items-baseline gap-1 flex-wrap">
            <span>Se entrega copia al sr chofer</span>
            <input
              className="border-b border-gray-400 bg-transparent w-44 focus:outline-none focus:border-orange-500"
              placeholder="nombre del chofer"
              value={chofer} onChange={e => setChofer(e.target.value)}
            />
            <span className="text-gray-400 italic text-xs">"N° de acta — se completa al generar"</span>
            <span>quedando notificado a su parecer y el transporte.</span>
          </div>
        </div>
      </div>

      {/* Email opcional del chofer */}
      <div className="border-t pt-4">
        <label className={labelCls}>¿El chofer quiere una copia por email? (opcional)</label>
        <input
          className={inputCls}
          type="email"
          placeholder="ejemplo@correo.com"
          value={emailChofer}
          onChange={e => setEmailChofer(e.target.value)}
        />
        {emailChofer.trim() && (
          <p className="text-xs text-orange-600 mt-1">
            Se enviará el acta en PDF a este correo al generar.
          </p>
        )}
      </div>

      {err && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</p>}

      <div className="flex gap-3 pt-2">
        <button onClick={onVolver} className={btnSecondary}><ChevronLeft size={15} />Cancelar</button>
        <button onClick={handleSubmit} disabled={cargando} className={btnPrimary}>
          <Check size={15} />{cargando ? 'Generando acta...' : 'Finalizar y generar acta'}
        </button>
      </div>
    </div>
  );
}

// ─── Menú de selección de tipo de ingreso ────────────────────────────────────
type TipoIngreso = 'planilla' | 'carnico' | 'vegetal' | 'nopago';

const opciones: { tipo: TipoIngreso; label: string; desc: string; icon: JSX.Element }[] = [
  { tipo: 'planilla', label: 'Planilla de Control',  desc: 'Vehículo sin productos vegetales ni cárnicos',  icon: <ClipboardList size={18} /> },
  { tipo: 'carnico',  label: 'Producto Cárnico',     desc: 'Vehículo con carga cárnica',                   icon: <Beef size={18} /> },
  { tipo: 'vegetal',  label: 'Producto Vegetal',     desc: 'Vehículo con carga vegetal',                   icon: <Leaf size={18} /> },
  { tipo: 'nopago',   label: 'No Pagó',              desc: 'Vehículo que no abonó el arancel',             icon: <Ban size={18} /> },
];

function MenuIngreso({ onVolver, onSelect }: { onVolver: () => void; onSelect: (t: TipoIngreso) => void }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onVolver} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
          <ChevronLeft size={16} />Volver
        </button>
        <h1 className="text-lg font-bold text-gray-900">Entrada a la Provincia</h1>
      </div>
      <p className="text-xs text-gray-400 uppercase tracking-widest font-medium">Seleccioná el tipo de ingreso</p>
      <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
        {opciones.map((op, i) => (
          <button
            key={op.tipo}
            onClick={() => onSelect(op.tipo)}
            className="w-full flex items-center justify-between px-5 py-4 bg-white hover:bg-gray-50 transition group"
          >
            <div className="flex items-center gap-4">
              <span className="text-xs font-bold text-gray-300 w-4">{i + 1}</span>
              <span className="text-gray-400 group-hover:text-gray-600 transition">{op.icon}</span>
              <div className="text-left">
                <p className="text-sm font-semibold text-gray-800">{op.label}</p>
                <p className="text-xs text-gray-400 mt-0.5">{op.desc}</p>
              </div>
            </div>
            <ChevronRight size={16} className="text-gray-300 group-hover:text-gray-500 transition flex-shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────
export function SaveanEntrada({ onVolver }: { onVolver: () => void }) {
  const { barreras } = useSavean();

  const [tipo, setTipo] = useState<TipoIngreso | null>(null);
  const [paso, setPaso] = useState<1 | 2 | 3 | 'ok'>(1);
  const [planillaId, setPlanillaId] = useState('');
  const [entradaId, setEntradaId] = useState('');
  const [cargando, setCargando] = useState(false);
  const [err, setErr] = useState('');
  const [ingresoNumero, setIngresoNumero] = useState('');
  const [emailEnviado, setEmailEnviado] = useState(false);

  const [step1, setStep1] = useState<Step1Data>({
    barreraId: '', tipoVehiculo: '', patente: '', procedencia: '',
    decomisoCg: '', decomisoCFruta: '', generarActa: false, esCargaCarnica: false,
  });
  const [step2, setStep2] = useState<Step2Data>({
    actaTipo: '', actaControl: '', localidad: '', departamento: '', provincia: '',
    interesadoNombre: '', interesadoDni: '', interesadoDomicilio: '',
    interesadoLocalidad: '', interesadoProvincia: '',
    vehiculo: '', chasis: '', acoplado: '', procedenteDe: '', destino: '', declaracion: '',
  });
  const [step3, setStep3] = useState<Step3Data>({
    remitenteNombre: '', remitenteCuit: '', remitenteLocalidadCod: '', remitenteProvinciaCod: '',
    destinatarioNombre: '', destinatarioCuit: '', destinatarioLocalidadCod: '', destinatarioProvinciaCod: '',
    destinoTipo: '', productos: [],
    transporteEmpresa: '', transporteCuit: '', transportePatente: '', transporteAcoplado: '', transporteLicencia: '',
    emailConductor: '',
    senasaNumero: '', telefonoChofer: '', destinoComercial: '', tipoCargaDetalle: '', destinoTipoCarnico: '',
  });

  const handleSubmit = async () => {
    setCargando(true);
    setErr('');
    try {
      const barrera = barreras.find(b => b.id === step1.barreraId);
      const payload = {
        entradaId: entradaId || null,
        barreraId: step1.barreraId,
        barreraNombre: barrera?.nombre || '',
        esCargaCarnica: step1.esCargaCarnica,
        tipoProducto: step1.esCargaCarnica ? 'carnico' : 'vegetal',
        ...step2,
        ...step3,
      };
      const res = await fetch(`${API_URL}/savean/entrada/ingresos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || 'Error al crear el ingreso.'); return; }
      setIngresoNumero(data.numero);
      setEmailEnviado(Boolean(step3.emailConductor));
      setPaso('ok');
    } catch { setErr('Error de conexión.'); }
    finally { setCargando(false); }
  };

  const resetear = () => {
    setPaso(1);
    setPlanillaId('');
    setEntradaId('');
    setIngresoNumero('');
    setEmailEnviado(false);
    setStep1({ barreraId: step1.barreraId, tipoVehiculo: '', patente: '', procedencia: '', decomisoCg: '', decomisoCFruta: '', generarActa: false, esCargaCarnica: false });
    setStep2({ actaTipo: '', actaControl: '', localidad: '', departamento: '', provincia: '', interesadoNombre: '', interesadoDni: '', interesadoDomicilio: '', interesadoLocalidad: '', interesadoProvincia: '', vehiculo: '', chasis: '', acoplado: '', procedenteDe: '', destino: '', declaracion: '' });
    setStep3({ remitenteNombre: '', remitenteCuit: '', remitenteLocalidadCod: '', remitenteProvinciaCod: '', destinatarioNombre: '', destinatarioCuit: '', destinatarioLocalidadCod: '', destinatarioProvinciaCod: '', destinoTipo: '', productos: [], transporteEmpresa: '', transporteCuit: '', transportePatente: '', transporteAcoplado: '', transporteLicencia: '', emailConductor: '', senasaNumero: '', telefonoChofer: '', destinoComercial: '', tipoCargaDetalle: '', destinoTipoCarnico: '' });
  };

  if (tipo === null) return <MenuIngreso onVolver={onVolver} onSelect={setTipo} />;

  if (tipo === 'carnico' || tipo === 'vegetal' || tipo === 'nopago') {
    const Acta = tipo === 'carnico' ? ActaCarnica : tipo === 'vegetal' ? ActaVegetal : ActaNoPago;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={() => setTipo(null)} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
            <ChevronLeft size={16} />Volver
          </button>
          <h1 className="text-lg font-bold text-gray-900">Entrada a la Provincia</h1>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <Acta onVolver={() => setTipo(null)} />
        </div>
      </div>
    );
  }

  // Barra de progreso
  const progreso = paso === 1 ? 33 : paso === 2 ? 66 : paso === 3 ? 100 : 100;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => setTipo(null)} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
          <ChevronLeft size={16} />Volver
        </button>
        <h1 className="text-lg font-bold text-gray-900">Entrada a la Provincia</h1>
      </div>

      {paso !== 'ok' && (paso !== 1 || step1.generarActa) && (
        <div className="w-full bg-gray-200 rounded-full h-1.5 mb-5">
          <div className="bg-green-500 h-1.5 rounded-full transition-all" style={{ width: `${progreso}%` }} />
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl p-5">
        {paso === 1 && (
          <Step1
            data={step1} onChange={d => setStep1(p => ({ ...p, ...d }))}
            barreras={barreras} planillaId={planillaId}
            onPlanillaCreada={setPlanillaId}
            onEntradaCreada={setEntradaId}
            onNext={() => setPaso(2)} onCancelar={() => setTipo(null)}
          />
        )}
        {paso === 2 && (
          <Step2
            data={step2} onChange={d => setStep2(p => ({ ...p, ...d }))}
            onNext={() => setPaso(3)} onBack={() => setPaso(1)}
          />
        )}
        {paso === 3 && (
          <Step3
            data={step3} onChange={d => setStep3(p => ({ ...p, ...d }))}
            onBack={() => setPaso(2)} onSubmit={handleSubmit} cargando={cargando}
            esCargaCarnica={step1.esCargaCarnica}
          />
        )}
        {paso === 'ok' && (
          <PantallaExito numero={ingresoNumero} emailEnviado={emailEnviado} onNuevo={resetear} />
        )}
        {err && <p className="text-xs text-red-600 mt-3 bg-red-50 border border-red-200 rounded px-3 py-2">{err}</p>}
      </div>
    </div>
  );
}
