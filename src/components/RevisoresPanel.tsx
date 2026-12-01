import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, Eye, EyeOff, UserCheck, X, Check } from 'lucide-react';

const apiUrl = (import.meta.env as any).VITE_API_URL || 'http://localhost:3000/api';

interface Revisor {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  programas: string[];
  visibilidad: 'desde_inicio' | 'desde_estado';
  estado_minimo: string | null;
  creado_en: string;
}

interface FormData {
  nombre: string;
  email: string;
  password: string;
  programas: string[];
  visibilidad: 'desde_inicio' | 'desde_estado';
  estado_minimo: string;
}

const FORM_VACÍO: FormData = {
  nombre: '', email: '', password: '', programas: [],
  visibilidad: 'desde_inicio', estado_minimo: '',
};

function token() { return localStorage.getItem('sc_token') || ''; }

export function RevisoresPanel({ programasDisponibles }: { programasDisponibles: string[] }) {
  const [revisores, setRevisores] = useState<Revisor[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState<{ modo: 'crear' | 'editar'; revisor?: Revisor } | null>(null);
  const [form, setForm] = useState<FormData>(FORM_VACÍO);
  const [errores, setErrores] = useState<Partial<FormData>>({});
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    try {
      const r = await fetch(`${apiUrl}/admin/revisores`, { headers: { Authorization: `Bearer ${token()}` } });
      const d = await r.json();
      setRevisores(d.revisores || []);
    } catch { setRevisores([]); }
    finally { setCargando(false); }
  };

  useEffect(() => { cargar(); }, []);

  const abrirCrear = () => {
    setForm(FORM_VACÍO);
    setErrores({});
    setModal({ modo: 'crear' });
  };

  const abrirEditar = (r: Revisor) => {
    setForm({
      nombre: r.nombre, email: r.email, password: '',
      programas: r.programas, visibilidad: r.visibilidad,
      estado_minimo: r.estado_minimo || '',
    });
    setErrores({});
    setModal({ modo: 'editar', revisor: r });
  };

  const validar = (): boolean => {
    const e: Partial<FormData> = {};
    if (!form.nombre.trim()) e.nombre = 'Requerido';
    if (!form.email.trim()) e.email = 'Requerido';
    if (modal?.modo === 'crear' && form.password.length < 8) e.password = 'Mínimo 8 caracteres';
    if (form.visibilidad === 'desde_estado' && !form.estado_minimo.trim()) e.estado_minimo = 'Requerido';
    setErrores(e);
    return Object.keys(e).length === 0;
  };

  const guardar = async () => {
    if (!validar()) return;
    setGuardando(true);
    try {
      const body: any = {
        nombre: form.nombre.trim(), email: form.email.trim(),
        programas: form.programas, visibilidad: form.visibilidad,
        estado_minimo: form.visibilidad === 'desde_estado' ? form.estado_minimo.trim() : null,
      };
      if (form.password) body.password = form.password;

      const url = modal?.modo === 'editar'
        ? `${apiUrl}/admin/revisores/${modal.revisor!.id}`
        : `${apiUrl}/admin/revisores`;
      const method = modal?.modo === 'editar' ? 'PATCH' : 'POST';

      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify(body),
      });
      if (!r.ok) { const d = await r.json(); setErrores({ email: d.error }); return; }
      setModal(null);
      cargar();
    } finally { setGuardando(false); }
  };

  const toggleActivo = async (r: Revisor) => {
    await fetch(`${apiUrl}/admin/revisores/${r.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ activo: !r.activo }),
    });
    cargar();
  };

  const eliminar = async (id: string) => {
    if (!confirm('¿Eliminar este revisor?')) return;
    await fetch(`${apiUrl}/admin/revisores/${id}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token()}` },
    });
    cargar();
  };

  const togglePrograma = (prog: string) => {
    setForm(prev => ({
      ...prev,
      programas: prev.programas.includes(prog)
        ? prev.programas.filter(p => p !== prog)
        : [...prev.programas, prog],
    }));
  };

  if (cargando) return <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-4 border-orange-500 border-t-transparent" /></div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-gray-900">Revisores Externos</h3>
          <p className="text-sm text-gray-500 mt-0.5">Usuarios con acceso limitado para aprobar o rechazar solicitudes de programas específicos.</p>
        </div>
        <button
          onClick={abrirCrear}
          className="flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
        >
          <Plus size={16} /> Nuevo revisor
        </button>
      </div>

      {revisores.length === 0 ? (
        <div className="bg-gray-50 border border-dashed border-gray-300 rounded-xl p-10 text-center">
          <UserCheck size={32} className="text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">No hay revisores externos configurados.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {revisores.map(r => (
            <div key={r.id} className={`bg-white border rounded-xl p-4 flex items-start gap-4 ${r.activo ? 'border-gray-200' : 'border-gray-100 opacity-60'}`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-gray-900 text-sm">{r.nombre}</p>
                  {!r.activo && <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">Inactivo</span>}
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{r.email}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {(r.programas || []).map(p => (
                    <span key={p} className="text-xs bg-orange-50 text-orange-700 border border-orange-100 px-2 py-0.5 rounded-full">{p}</span>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-1.5">
                  {r.visibilidad === 'desde_inicio' ? 'Ve tickets desde que entran' : `Ve tickets desde estado: "${r.estado_minimo}"`}
                </p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button onClick={() => toggleActivo(r)} title={r.activo ? 'Desactivar' : 'Activar'} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
                  {r.activo ? <Eye size={16} /> : <EyeOff size={16} />}
                </button>
                <button onClick={() => abrirEditar(r)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
                  <Pencil size={16} />
                </button>
                <button onClick={() => eliminar(r.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg my-8">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h3 className="font-bold text-gray-900">{modal.modo === 'crear' ? 'Nuevo revisor externo' : 'Editar revisor'}</h3>
              <button onClick={() => setModal(null)} className="text-gray-400 hover:text-gray-700"><X size={20} /></button>
            </div>
            <div className="p-6 space-y-4">

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Nombre</label>
                  <input
                    value={form.nombre}
                    onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                    placeholder="Juan García"
                  />
                  {errores.nombre && <p className="text-red-500 text-xs mt-0.5">{errores.nombre}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                    placeholder="revisor@ejemplo.com"
                  />
                  {errores.email && <p className="text-red-500 text-xs mt-0.5">{errores.email}</p>}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Contraseña {modal.modo === 'editar' && <span className="text-gray-400 font-normal">(dejar vacío para no cambiar)</span>}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={e => setForm(p => ({ ...p, password: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  placeholder="Mínimo 8 caracteres"
                />
                {errores.password && <p className="text-red-500 text-xs mt-0.5">{errores.password}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">Programas que puede revisar</label>
                {programasDisponibles.length === 0 ? (
                  <p className="text-xs text-gray-400">No hay programas disponibles.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {programasDisponibles.map(p => {
                      const sel = form.programas.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => togglePrograma(p)}
                          className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors ${
                            sel ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-gray-600 border-gray-300 hover:border-orange-400'
                          }`}
                        >
                          {sel && <Check size={12} />}{p}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">¿Desde cuándo ve los tickets?</label>
                <div className="flex gap-3">
                  {(['desde_inicio', 'desde_estado'] as const).map(v => (
                    <label key={v} className={`flex-1 flex items-center gap-2 border rounded-lg p-3 cursor-pointer transition-colors ${form.visibilidad === v ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-orange-300'}`}>
                      <input type="radio" className="accent-orange-600" checked={form.visibilidad === v} onChange={() => setForm(p => ({ ...p, visibilidad: v, estado_minimo: '' }))} />
                      <span className="text-sm font-medium text-gray-700">
                        {v === 'desde_inicio' ? 'Desde que entra' : 'Desde un estado'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {form.visibilidad === 'desde_estado' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Estado mínimo para que sea visible</label>
                  <input
                    value={form.estado_minimo}
                    onChange={e => setForm(p => ({ ...p, estado_minimo: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                    placeholder="Ej: en revisión, pendiente de aprobación..."
                  />
                  {errores.estado_minimo && <p className="text-red-500 text-xs mt-0.5">{errores.estado_minimo}</p>}
                </div>
              )}

            </div>
            <div className="p-6 pt-0 flex gap-3">
              <button onClick={() => setModal(null)} className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                Cancelar
              </button>
              <button onClick={guardar} disabled={guardando} className="flex-1 px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold transition-colors disabled:opacity-50">
                {guardando ? 'Guardando...' : modal.modo === 'crear' ? 'Crear revisor' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
