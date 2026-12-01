import { useState } from 'react';
import { useFormularios } from '../context/FormulariosContext';
import { FileText, Plus, Trash2, Layers, X, Edit2, User, Building2, ToggleLeft, ToggleRight } from 'lucide-react';
import { FormularioBuilder } from './FormularioBuilder';
import { PRESETS_DISPONIBLES, PresetFormulario } from './formularios-presets';
import { CampoFormulario, Formulario } from '../types/formularios';

function generarId(): string {
  return `campo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// ─── Lógica de agrupación ────────────────────────────────────────────────────

function getBasePrograma(programa: string): string | null {
  if (/desarrollo minero/i.test(programa)) return 'Desarrollo Minero';
  if (/formali[zs]aci[oó]n minera/i.test(programa)) return 'Formalización Minera';
  return null;
}

interface GrupoMinero {
  key: string;
  label: string;
  pf: Formulario | null;
  pj: Formulario | null;
}

function buildGrupos(formularios: Formulario[]): { grupos: GrupoMinero[]; individuales: Formulario[] } {
  const gruposMap: Record<string, GrupoMinero> = {};
  const individuales: Formulario[] = [];

  for (const f of formularios) {
    const key = getBasePrograma(f.programa);
    if (!key) {
      individuales.push(f);
      continue;
    }
    if (!gruposMap[key]) {
      gruposMap[key] = { key, label: key, pf: null, pj: null };
    }
    const g = gruposMap[key];
    // Si hay duplicados, conservar el que tiene más campos
    if (f.personasFisicas && (!g.pf || (f.campos?.length ?? 0) >= (g.pf.campos?.length ?? 0))) {
      g.pf = f;
    }
    if (f.personasJuridicas && (!g.pj || (f.campos?.length ?? 0) >= (g.pj.campos?.length ?? 0))) {
      g.pj = f;
    }
  }

  // Orden fijo: DM primero, FM segundo
  const orden = ['Desarrollo Minero', 'Formalización Minera'];
  const grupos = orden
    .filter((k) => gruposMap[k])
    .map((k) => gruposMap[k]);

  return { grupos, individuales };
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

// ─── Fila de grupo minero ─────────────────────────────────────────────────────
function FilaGrupo({
  grupo,
  onEditarPF,
  onEditarPJ,
  onToggle,
  onEliminar,
  cargando,
}: {
  grupo: GrupoMinero;
  onEditarPF: () => void;
  onEditarPJ: () => void;
  onToggle: () => void;
  onEliminar: () => void;
  cargando: boolean;
}) {
  const activoPF = grupo.pf?.activo ?? false;
  const activoPJ = grupo.pj?.activo ?? false;
  const activo = activoPF || activoPJ;

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50">
      {/* Nombre del programa */}
      <td className="px-5 py-4">
        <p className="font-semibold text-gray-800 text-sm">{grupo.label}</p>
        <div className="flex gap-2 mt-1.5">
          {grupo.pf ? (
            <button
              onClick={onEditarPF}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors"
            >
              <User size={10} /> Persona Física · {grupo.pf.campos?.length ?? 0} campos
              <Edit2 size={9} className="ml-0.5 opacity-60" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs text-gray-400 border border-dashed border-gray-200">
              <User size={10} /> Sin form PF
            </span>
          )}
          {grupo.pj ? (
            <button
              onClick={onEditarPJ}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 transition-colors"
            >
              <Building2 size={10} /> Persona Jurídica · {grupo.pj.campos?.length ?? 0} campos
              <Edit2 size={9} className="ml-0.5 opacity-60" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs text-gray-400 border border-dashed border-gray-200">
              <Building2 size={10} /> Sin form PJ
            </span>
          )}
        </div>
      </td>

      {/* Toggle activo */}
      <td className="px-5 py-4">
        <button
          onClick={onToggle}
          disabled={cargando}
          className="flex items-center gap-2 group disabled:opacity-50"
          title={activo ? 'Desactivar programa' : 'Activar programa'}
        >
          {activo ? (
            <ToggleRight size={28} className="text-green-500 group-hover:text-green-600 transition-colors" />
          ) : (
            <ToggleLeft size={28} className="text-gray-300 group-hover:text-gray-400 transition-colors" />
          )}
          <span className={`text-xs font-medium ${activo ? 'text-green-600' : 'text-gray-400'}`}>
            {activo ? 'Activo' : 'Inactivo'}
          </span>
        </button>
      </td>

      {/* Acciones */}
      <td className="px-4 py-4 text-right">
        <button
          onClick={onEliminar}
          className="text-gray-300 hover:text-red-500 transition-colors"
          title="Eliminar grupo"
        >
          <Trash2 size={15} />
        </button>
      </td>
    </tr>
  );
}

// ─── Panel principal ──────────────────────────────────────────────────────────
export function FormulariosPanel() {
  const { formularios, actualizarCampos, actualizarInfo, crearFormulario, eliminarFormulario, activarFormulario, desactivarFormulario } = useFormularios();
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

  const { grupos, individuales } = buildGrupos(formularios);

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

  const handleToggleGrupo = async (grupo: GrupoMinero) => {
    const activo = grupo.pf?.activo || grupo.pj?.activo;
    setCargando(true);
    try {
      const forms = [grupo.pf, grupo.pj].filter(Boolean) as Formulario[];
      for (const f of forms) {
        if (activo && f.activo) await desactivarFormulario(f.id);
        if (!activo && !f.activo) await activarFormulario(f.id);
      }
    } finally {
      setCargando(false);
    }
  };

  const handleEliminarGrupo = async (grupo: GrupoMinero) => {
    const nombres = [grupo.pf && 'Persona Física', grupo.pj && 'Persona Jurídica'].filter(Boolean).join(' y ');
    if (!window.confirm(`¿Eliminar los formularios de ${grupo.label} (${nombres})?`)) return;
    setCargando(true);
    try {
      if (grupo.pf) await eliminarFormulario(grupo.pf.id);
      if (grupo.pj) await eliminarFormulario(grupo.pj.id);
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

      {/* Tabla de programas mineros (agrupados) */}
      {grupos.length > 0 && (
        <div className="border border-gray-200 rounded overflow-hidden bg-white">
          <div className="bg-gray-100 border-b border-gray-200 px-5 py-2.5 flex items-center gap-2">
            <span className="text-sm font-medium text-gray-700">Programas Mineros</span>
            <span className="text-xs text-gray-400">— activar/desactivar habilita el formulario público</span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left text-xs font-semibold text-gray-600 px-5 py-3">Programa</th>
                <th className="text-left text-xs font-semibold text-gray-600 px-5 py-3">Estado</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((grupo) => (
                <FilaGrupo
                  key={grupo.key}
                  grupo={grupo}
                  onEditarPF={() => grupo.pf && setFormularioEditando(grupo.pf.id)}
                  onEditarPJ={() => grupo.pj && setFormularioEditando(grupo.pj.id)}
                  onToggle={() => handleToggleGrupo(grupo)}
                  onEliminar={() => handleEliminarGrupo(grupo)}
                  cargando={cargando}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tabla de otros formularios */}
      <div className="border border-gray-200 rounded overflow-hidden bg-white">
        <div className="bg-gray-100 border-b border-gray-200 px-5 py-2.5">
          <span className="text-sm font-medium text-gray-700">Otros Formularios</span>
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
            {individuales.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-sm text-gray-400">
                  No hay otros formularios.
                </td>
              </tr>
            ) : (
              individuales.map((f) => (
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
