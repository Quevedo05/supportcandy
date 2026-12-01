import { useState, useEffect } from 'react';
import { Megaphone, Plus, Trash2, Edit2, X, ExternalLink, ToggleLeft, ToggleRight, GripVertical } from 'lucide-react';
import { httpClient } from '../services/http-client';

interface Credito {
  id: string;
  nombre: string;
  descripcion: string | null;
  monto: string | null;
  condiciones: string | null;
  url_externa: string;
  activo: boolean;
  orden: number;
}

const VACIO: Omit<Credito, 'id' | 'activo' | 'orden'> = {
  nombre: '',
  descripcion: '',
  monto: '',
  condiciones: '',
  url_externa: '',
};

// ─── Modal crear / editar ─────────────────────────────────────────────────────
function ModalCredito({
  inicial,
  onGuardar,
  onCerrar,
}: {
  inicial?: Credito;
  onGuardar: (data: typeof VACIO) => Promise<void>;
  onCerrar: () => void;
}) {
  const [form, setForm] = useState({
    nombre: inicial?.nombre ?? '',
    descripcion: inicial?.descripcion ?? '',
    monto: inicial?.monto ?? '',
    condiciones: inicial?.condiciones ?? '',
    url_externa: inicial?.url_externa ?? '',
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nombre.trim()) return setError('El nombre es obligatorio');
    if (!form.url_externa.trim()) return setError('La URL de solicitud es obligatoria');
    setGuardando(true);
    try {
      await onGuardar(form);
    } catch (err: any) {
      setError(err.message || 'Error al guardar');
    } finally {
      setGuardando(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';
  const labelCls = 'block text-xs font-semibold text-gray-600 mb-1';

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 bg-gray-50">
          <h3 className="font-semibold text-gray-800">{inicial ? 'Editar crédito' : 'Nuevo crédito'}</h3>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-700">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded">{error}</p>}

          <div>
            <label className={labelCls}>Nombre del programa *</label>
            <input className={inputCls} value={form.nombre} onChange={set('nombre')} placeholder="Ej: Desarrollo Minero" />
          </div>

          <div>
            <label className={labelCls}>Descripción</label>
            <textarea className={inputCls} rows={3} value={form.descripcion ?? ''} onChange={set('descripcion')}
              placeholder="Texto que verá el ciudadano en el portal de créditos" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Monto máximo</label>
              <input className={inputCls} value={form.monto ?? ''} onChange={set('monto')} placeholder="Ej: hasta $30.000.000" />
            </div>
            <div>
              <label className={labelCls}>Condiciones / Tasa</label>
              <input className={inputCls} value={form.condiciones ?? ''} onChange={set('condiciones')} placeholder="Ej: 50% BADLAR · 36 meses" />
            </div>
          </div>

          <div>
            <label className={labelCls}>URL de solicitud (donde se redirige al ciudadano) *</label>
            <input className={inputCls} value={form.url_externa} onChange={set('url_externa')}
              placeholder="https://..." type="url" />
            <p className="text-xs text-gray-400 mt-1">El botón "Solicitar" del portal redirigirá a esta URL</p>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button type="button" onClick={onCerrar}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 border border-gray-300 rounded-lg">
              Cancelar
            </button>
            <button type="submit" disabled={guardando}
              className="px-5 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg disabled:opacity-50">
              {guardando ? 'Guardando...' : (inicial ? 'Guardar cambios' : 'Crear crédito')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Panel principal ──────────────────────────────────────────────────────────
export function CreditosPanel() {
  const [creditos, setCreditos] = useState<Credito[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<Credito | null>(null);

  const cargar = async () => {
    setCargando(true);
    try {
      const { creditos: list } = await httpClient.get<{ creditos: any[] }>('/creditos');
      setCreditos(list.map((c) => ({ ...c, activo: Boolean(c.activo) })));
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, []);

  const handleCrear = async (data: typeof VACIO) => {
    const nuevo = await httpClient.post<Credito>('/creditos', { ...data, activo: false, orden: creditos.length });
    setCreditos((prev) => [...prev, { ...nuevo, activo: Boolean(nuevo.activo) }]);
    setModalAbierto(false);
  };

  const handleEditar = async (data: typeof VACIO) => {
    if (!editando) return;
    const actualizado = await httpClient.patch<Credito>(`/creditos/${editando.id}`, data);
    setCreditos((prev) => prev.map((c) => c.id === editando.id ? { ...actualizado, activo: Boolean(actualizado.activo) } : c));
    setEditando(null);
  };

  const handleToggle = async (credito: Credito) => {
    const actualizado = await httpClient.patch<Credito>(`/creditos/${credito.id}`, { activo: !credito.activo });
    setCreditos((prev) => prev.map((c) => c.id === credito.id ? { ...actualizado, activo: Boolean(actualizado.activo) } : c));
  };

  const handleEliminar = async (id: string) => {
    if (!window.confirm('¿Eliminar este crédito del portal?')) return;
    await httpClient.delete(`/creditos/${id}`);
    setCreditos((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Megaphone size={24} className="text-gray-600" />
          <div>
            <h2 className="text-xl font-semibold text-gray-800">Portal de Créditos</h2>
            <p className="text-xs text-gray-400">Los créditos activos aparecen en el portal público</p>
          </div>
        </div>
        <button
          onClick={() => setModalAbierto(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <Plus size={15} /> Publicar crédito
        </button>
      </div>

      {/* Lista */}
      <div className="border border-gray-200 rounded-xl overflow-hidden bg-white">
        {cargando ? (
          <div className="p-10 text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-500 border-t-transparent mx-auto" />
          </div>
        ) : creditos.length === 0 ? (
          <div className="p-10 text-center">
            <Megaphone size={36} className="text-gray-200 mx-auto mb-3" />
            <p className="text-sm text-gray-400">No hay créditos publicados todavía.</p>
            <p className="text-xs text-gray-300 mt-1">Hacé clic en "Publicar crédito" para agregar uno.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {creditos.map((credito) => (
              <div key={credito.id} className="flex items-start gap-4 px-5 py-4 hover:bg-gray-50 transition-colors">
                {/* Drag handle (visual only) */}
                <div className="pt-1 text-gray-200 cursor-grab">
                  <GripVertical size={18} />
                </div>

                {/* Contenido */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="font-semibold text-gray-800 text-sm">{credito.nombre}</p>
                    {credito.activo ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Publicado</span>
                    ) : (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">Oculto</span>
                    )}
                  </div>
                  {credito.descripcion && (
                    <p className="text-xs text-gray-500 line-clamp-2 mb-1">{credito.descripcion}</p>
                  )}
                  <div className="flex items-center gap-3 flex-wrap">
                    {credito.monto && (
                      <span className="text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100">
                        {credito.monto}
                      </span>
                    )}
                    {credito.condiciones && (
                      <span className="text-xs text-gray-500">{credito.condiciones}</span>
                    )}
                    <a
                      href={credito.url_externa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-gray-400 hover:text-blue-600 flex items-center gap-1 transition-colors"
                    >
                      <ExternalLink size={11} /> Ver URL
                    </a>
                  </div>
                </div>

                {/* Acciones */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleToggle(credito)}
                    title={credito.activo ? 'Ocultar del portal' : 'Publicar en el portal'}
                    className="flex items-center gap-1.5 text-xs font-medium transition-colors"
                  >
                    {credito.activo ? (
                      <ToggleRight size={26} className="text-green-500 hover:text-green-600" />
                    ) : (
                      <ToggleLeft size={26} className="text-gray-300 hover:text-gray-400" />
                    )}
                  </button>
                  <button
                    onClick={() => setEditando(credito)}
                    className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                    title="Editar"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    onClick={() => handleEliminar(credito.id)}
                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                    title="Eliminar"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Info API pública */}
      <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 text-xs text-blue-700">
        <strong>Endpoint público:</strong> <code className="bg-blue-100 px-1 py-0.5 rounded">/api/creditos/publicos</code>
        {' '}— la landing puede consumir este endpoint para mostrar los créditos activos en tiempo real.
      </div>

      {modalAbierto && (
        <ModalCredito onGuardar={handleCrear} onCerrar={() => setModalAbierto(false)} />
      )}
      {editando && (
        <ModalCredito inicial={editando} onGuardar={handleEditar} onCerrar={() => setEditando(null)} />
      )}
    </div>
  );
}
