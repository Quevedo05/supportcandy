import { useState } from 'react';
import { useFormularios } from '../context/FormulariosContext';
import { FileText, Plus, Trash2, Layers, X } from 'lucide-react';
import { FormularioBuilder } from './FormularioBuilder';
import { PRESETS_DISPONIBLES, PresetFormulario } from './formularios-presets';
import { CampoFormulario } from '../types/formularios';

function generarId(): string {
  return `campo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// ─── Modal selección de plantilla ────────────────────────────────────────────
function ModalPlantillas({
  onSeleccionar,
  onVacio,
  onCerrar,
}: {
  onSeleccionar: (preset: PresetFormulario) => void;
  onVacio: () => void;
  onCerrar: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-gray-50">
          <h3 className="font-semibold text-gray-800">Crear formulario</h3>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-700 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-gray-500">¿Querés cargar una plantilla o empezar desde cero?</p>

          {/* Plantillas */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Plantillas disponibles</p>
            {PRESETS_DISPONIBLES.map((p) => (
              <button
                key={p.key}
                onClick={() => onSeleccionar(p.preset)}
                className="w-full text-left px-4 py-3 border border-gray-200 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors group"
              >
                <p className="text-sm font-semibold text-gray-800 group-hover:text-blue-700">{p.label}</p>
                <p className="text-xs text-gray-400 mt-0.5">{p.tag}</p>
              </button>
            ))}
          </div>

          <div className="border-t border-gray-100 pt-3">
            <button
              onClick={onVacio}
              className="w-full text-left px-4 py-3 border border-dashed border-gray-300 rounded-lg hover:border-gray-400 hover:bg-gray-50 transition-colors text-sm text-gray-500 hover:text-gray-700"
            >
              Empezar con formulario vacío
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Panel principal ──────────────────────────────────────────────────────────
export function FormulariosPanel() {
  const { formularios, actualizarCampos, actualizarInfo, crearFormulario, eliminarFormulario } = useFormularios();
  const [formularioEditando, setFormularioEditando] = useState<string | null>(null);
  const [mostrarPlantillas, setMostrarPlantillas] = useState(false);
  const [cargando, setCargando] = useState(false);

  if (formularioEditando) {
    const formulario = formularios.find((f) => f.id === formularioEditando);
    if (!formulario) return null;
    return (
      <FormularioBuilder
        formulario={formulario}
        onGuardar={async (campos, info) => {
          await actualizarCampos(formulario.id, campos);
          await actualizarInfo(formulario.id, info);
          setFormularioEditando(null);
        }}
        onCancelar={() => setFormularioEditando(null)}
      />
    );
  }

  const handleVacio = async () => {
    setMostrarPlantillas(false);
    setCargando(true);
    try {
      const id = await crearFormulario();
      setFormularioEditando(id);
    } finally {
      setCargando(false);
    }
  };

  const handleDesdePreset = async (preset: PresetFormulario) => {
    setMostrarPlantillas(false);
    setCargando(true);
    try {
      const id = await crearFormulario();
      const campos: CampoFormulario[] = preset.campos.map((c) => ({ ...c, id: generarId() }));
      await actualizarCampos(id, campos);
      await actualizarInfo(id, preset.info);
      setFormularioEditando(id);
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FileText size={24} className="text-gray-600" />
          <h2 className="text-xl font-semibold text-gray-800">Formularios</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMostrarPlantillas(true)}
            disabled={cargando}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 hover:border-gray-400 hover:bg-gray-50 text-gray-700 text-sm font-medium rounded transition-colors disabled:opacity-50"
          >
            <Layers size={15} /> Desde plantilla
          </button>
          <button
            onClick={handleVacio}
            disabled={cargando}
            className="flex items-center gap-2 px-4 py-2 bg-[#2196F3] hover:bg-[#1976D2] text-white text-sm font-medium rounded transition-colors disabled:opacity-50"
          >
            <Plus size={15} /> {cargando ? 'Creando…' : 'Nuevo Formulario'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-gray-200 rounded overflow-hidden bg-white">
        <div className="bg-gray-100 border-b border-gray-200 px-5 py-2.5">
          <span className="text-sm font-medium text-gray-700">Lista de Formularios</span>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50">
              <th className="text-left text-xs font-semibold text-gray-600 px-5 py-3">Nombre</th>
              <th className="text-left text-xs font-semibold text-gray-600 px-4 py-3">Programa</th>
              <th className="text-center text-xs font-semibold text-gray-600 px-4 py-3">Campos</th>
              <th className="text-center text-xs font-semibold text-gray-600 px-4 py-3">Estado</th>
              <th className="text-center text-xs font-semibold text-gray-600 px-4 py-3">P. Físicas</th>
              <th className="text-center text-xs font-semibold text-gray-600 px-4 py-3">P. Jurídicas</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {formularios.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-sm text-gray-400">
                  No hay formularios. Creá uno con "Nuevo Formulario" o cargá una plantilla.
                </td>
              </tr>
            ) : (
              formularios.map((f) => (
                <tr
                  key={f.id}
                  className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer"
                  onClick={() => setFormularioEditando(f.id)}
                >
                  <td className="px-5 py-3 font-medium text-gray-800">{f.nombre || f.programa || '(sin nombre)'}</td>
                  <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{f.programa || '—'}</td>
                  <td className="px-4 py-3 text-center text-gray-600">{f.campos?.length ?? 0}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${f.activo ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                      {f.activo ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <input type="checkbox" checked={f.personasFisicas ?? false} readOnly className="w-4 h-4 accent-blue-600 cursor-default" />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <input type="checkbox" checked={f.personasJuridicas ?? false} readOnly className="w-4 h-4 accent-blue-600 cursor-default" />
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={async () => {
                        if (window.confirm('¿Eliminar este formulario?')) await eliminarFormulario(f.id);
                      }}
                      className="text-gray-400 hover:text-red-600 transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {mostrarPlantillas && (
        <ModalPlantillas
          onSeleccionar={handleDesdePreset}
          onVacio={handleVacio}
          onCerrar={() => setMostrarPlantillas(false)}
        />
      )}
    </div>
  );
}
