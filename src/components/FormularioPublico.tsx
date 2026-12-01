import { useState, useEffect } from 'react';
import { CampoFormulario, ValoresCampos } from '../types/formularios';
import { FormularioDinamico } from './FormularioDinamico';
import { validarRespuestasCampos } from '../utils/validarCampos';
import { CheckCircle2, ChevronRight, User, Building2 } from 'lucide-react';

const API_URL = (import.meta.env as any).VITE_API_URL || 'http://localhost:3000/api';

interface FormPublico {
  formularioId: string;
  nombre: string;
  programa: string;
  campos: CampoFormulario[];
  personas_fisicas: boolean;
  personas_juridicas: boolean;
}

interface Props {
  programaKey: string;
}

type Paso = 'cargando' | 'error_carga' | 'seleccionar_tipo' | 'formulario' | 'enviando' | 'exito';

function esCampoVisible(campo: CampoFormulario, campos: CampoFormulario[], valores: ValoresCampos): boolean {
  if (!campo.condicion) return true;
  const ctrl = campos.find((c) => c.campo === campo.condicion!.campo);
  if (!ctrl) return false;
  return campo.condicion.valor.includes(valores[ctrl.id] ?? '');
}

function construirDescripcion(campos: CampoFormulario[], valores: ValoresCampos): string {
  return [...campos]
    .sort((a, b) => a.orden - b.orden)
    .filter((c) => esCampoVisible(c, campos, valores))
    .filter((c) => valores[c.id])
    .map((c) => {
      const v = valores[c.id];
      if (v.startsWith('data:')) return `${c.label}: [Adjunto]${v}\n`;
      return `${c.label}: ${v}\n`;
    })
    .join('');
}

function extraerDato(slug: string, campos: CampoFormulario[], valores: ValoresCampos): string {
  const campo = campos.find((c) => c.campo === slug);
  return campo ? (valores[campo.id] ?? '') : '';
}

function matchProgramaKey(programa: string, key: string): boolean {
  const p = programa.toLowerCase();
  if (key === 'desarrollo-minero') return p.includes('desarrollo minero');
  if (key === 'formalizacion-minera') return p.includes('formalización minera') || p.includes('formalizacion minera') || p.includes('formaliz');
  return false;
}

function tituloDesdeKey(key: string): string {
  if (key === 'desarrollo-minero') return 'Desarrollo Minero';
  if (key === 'formalizacion-minera') return 'Formalización Minera';
  return key;
}

export function FormularioPublico({ programaKey }: Props) {
  const [paso, setPaso] = useState<Paso>('cargando');
  const [formularios, setFormularios] = useState<FormPublico[]>([]);
  const [seleccionado, setSeleccionado] = useState<FormPublico | null>(null);
  const [valores, setValores] = useState<ValoresCampos>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorEnvio, setErrorEnvio] = useState('');
  const [ticketNumero, setTicketNumero] = useState('');

  useEffect(() => {
    fetch(`${API_URL}/formularios/publicos/activos`)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((data: FormPublico[]) => {
        const coincidentes = data.filter((f) => matchProgramaKey(f.programa, programaKey));
        if (coincidentes.length === 0) {
          setPaso('error_carga');
          return;
        }
        setFormularios(coincidentes);
        const tienePF = coincidentes.some((f) => f.personas_fisicas);
        const tienePJ = coincidentes.some((f) => f.personas_juridicas);
        if (tienePF && tienePJ) {
          setPaso('seleccionar_tipo');
        } else {
          setSeleccionado(coincidentes[0]);
          setPaso('formulario');
        }
      })
      .catch(() => setPaso('error_carga'));
  }, [programaKey]);

  const seleccionarTipo = (tipo: 'fisica' | 'juridica') => {
    const form = formularios.find((f) =>
      tipo === 'fisica' ? f.personas_fisicas : f.personas_juridicas
    );
    if (!form) return;
    setSeleccionado(form);
    setPaso('formulario');
  };

  const handleChange = (campoId: string, valor: string) => {
    setValores((prev) => ({ ...prev, [campoId]: valor }));
    if (errores[campoId]) {
      setErrores((prev) => { const e = { ...prev }; delete e[campoId]; return e; });
    }
  };

  const handleEnviar = async () => {
    if (!seleccionado) return;
    const errs = validarRespuestasCampos(seleccionado.campos, valores);
    if (Object.keys(errs).length > 0) {
      setErrores(errs);
      const primero = seleccionado.campos
        .sort((a, b) => a.orden - b.orden)
        .find((c) => errs[c.id]);
      if (primero) {
        document.getElementById(`campo-${primero.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    setPaso('enviando');
    setErrorEnvio('');

    const descripcion = construirDescripcion(seleccionado.campos, valores);
    const nombre =
      extraerDato('cf_nombre_y_apellido', seleccionado.campos, valores) ||
      extraerDato('cf_razon_social', seleccionado.campos, valores) ||
      extraerDato('cf_nombre_y_apellido_representante_legal', seleccionado.campos, valores) ||
      'Ciudadano';
    const dni = extraerDato('cf_cuit', seleccionado.campos, valores);
    const email = extraerDato('cf_mail', seleccionado.campos, valores);
    const telefono = extraerDato('cf_telefono_movil', seleccionado.campos, valores);

    try {
      const res = await fetch(`${API_URL}/tickets/crear-desde-formulario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formularioId: seleccionado.formularioId,
          nombreCiudadano: nombre,
          ciudadanoDni: dni,
          emailCiudadano: email,
          telefonoCiudadano: telefono,
          descripcion,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Error al enviar la solicitud');
      }
      const data = await res.json();
      setTicketNumero(data.numero ?? data.ticketId ?? '');
      setPaso('exito');
    } catch (err: any) {
      setErrorEnvio(err.message || 'No se pudo enviar la solicitud. Intente nuevamente.');
      setPaso('formulario');
    }
  };

  const titulo = tituloDesdeKey(programaKey);

  if (paso === 'cargando') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-4 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (paso === 'error_carga') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow p-8 max-w-md w-full text-center">
          <p className="text-gray-500 text-sm">
            No se encontró el formulario de <strong>{titulo}</strong>. Por favor, intente más tarde o comuníquese con la agencia.
          </p>
        </div>
      </div>
    );
  }

  if (paso === 'exito') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-10 max-w-md w-full text-center space-y-4">
          <CheckCircle2 size={56} className="text-green-500 mx-auto" />
          <h2 className="text-2xl font-bold text-gray-900">Solicitud enviada</h2>
          {ticketNumero && (
            <p className="text-sm text-gray-500">
              Número de solicitud: <strong className="text-gray-800">{ticketNumero}</strong>
            </p>
          )}
          <p className="text-sm text-gray-500">
            Recibimos tu solicitud de <strong>{seleccionado?.programa ?? titulo}</strong>. Nos pondremos en contacto a la brevedad.
          </p>
        </div>
      </div>
    );
  }

  if (paso === 'seleccionar_tipo') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-8 max-w-md w-full space-y-6">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-1">Programa</p>
            <h2 className="text-xl font-bold text-gray-900">{titulo}</h2>
          </div>
          <p className="text-sm text-gray-600">¿Cómo querés solicitar el programa?</p>
          <div className="space-y-3">
            <button
              onClick={() => seleccionarTipo('fisica')}
              className="w-full flex items-center gap-4 px-5 py-4 border-2 border-gray-200 rounded-xl hover:border-blue-400 hover:bg-blue-50 transition-colors group text-left"
            >
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center shrink-0 group-hover:bg-blue-200 transition-colors">
                <User size={20} className="text-blue-600" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-800 group-hover:text-blue-700">Persona Física</p>
                <p className="text-xs text-gray-400">Productor, comerciante o industrial minero individual</p>
              </div>
              <ChevronRight size={18} className="text-gray-300 group-hover:text-blue-400 shrink-0" />
            </button>

            <button
              onClick={() => seleccionarTipo('juridica')}
              className="w-full flex items-center gap-4 px-5 py-4 border-2 border-gray-200 rounded-xl hover:border-blue-400 hover:bg-blue-50 transition-colors group text-left"
            >
              <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center shrink-0 group-hover:bg-purple-200 transition-colors">
                <Building2 size={20} className="text-purple-600" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-800 group-hover:text-blue-700">Persona Jurídica</p>
                <p className="text-xs text-gray-400">Sociedad, empresa o entidad con personería jurídica</p>
              </div>
              <ChevronRight size={18} className="text-gray-300 group-hover:text-blue-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // paso === 'formulario' | 'enviando'
  const enviando = paso === 'enviando';

  return (
    <div className="min-h-screen bg-gray-50 pb-16">
      <header className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shrink-0">
            <span className="text-white text-xs font-bold">AQ</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-gray-400 leading-none">Agencia Calidad San Juan</p>
            <p className="text-sm font-semibold text-gray-800 truncate">{seleccionado?.programa ?? titulo}</p>
          </div>
          {(seleccionado?.personas_fisicas || seleccionado?.personas_juridicas) && formularios.length > 1 && (
            <button
              onClick={() => { setSeleccionado(null); setValores({}); setErrores({}); setPaso('seleccionar_tipo'); }}
              className="text-xs text-blue-600 hover:text-blue-800 shrink-0"
            >
              Cambiar tipo
            </button>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-6 space-y-6">
        {errorEnvio && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
            {errorEnvio}
          </div>
        )}

        {seleccionado && (
          <div
            id="campos-formulario"
            className="bg-white rounded-xl shadow-sm border border-gray-100 p-6"
          >
            {seleccionado.campos.map((c) => (
              <span key={c.id} id={`campo-${c.id}`} />
            ))}
            <FormularioDinamico
              campos={seleccionado.campos}
              valores={valores}
              errores={errores}
              onChange={handleChange}
              modo="publico"
              disabled={enviando}
            />
          </div>
        )}

        <button
          onClick={handleEnviar}
          disabled={enviando}
          className="w-full py-3 px-6 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors text-sm"
        >
          {enviando ? 'Enviando...' : 'Enviar solicitud'}
        </button>
      </main>
    </div>
  );
}
