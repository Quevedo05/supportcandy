import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { CheckCircle2, XCircle, Clock, ChevronDown, ChevronUp, LogOut, FileText } from 'lucide-react';

const apiUrl = (import.meta.env as any).VITE_API_URL || 'http://localhost:3000/api';

type Decision = 'aprobado' | 'rechazado';

interface Ticket {
  ticketId: string;
  numero: string;
  titulo: string;
  estado: string;
  fecha_creacion: string;
  ciudadano_nombre: string;
  ciudadano_email: string;
  ciudadano_telefono: string;
  ciudadano_dni: string;
  formulario_programa: string;
  revisionId: string | null;
  decision: Decision | null;
  observacion: string | null;
  fechaDecision: string | null;
}

interface ModalDecision {
  ticket: Ticket;
  tipo: Decision;
}

function estadoBadge(estado: string) {
  const map: Record<string, string> = {
    abierto: 'bg-blue-100 text-blue-700',
    'en revisión': 'bg-yellow-100 text-yellow-700',
    aprobado: 'bg-green-100 text-green-700',
    rechazado: 'bg-red-100 text-red-700',
    cerrado: 'bg-gray-100 text-gray-500',
  };
  const cls = map[estado?.toLowerCase()] || 'bg-gray-100 text-gray-600';
  return <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${cls}`}>{estado}</span>;
}

function decisionBadge(decision: Decision | null) {
  if (!decision) return <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-500">Sin decisión</span>;
  if (decision === 'aprobado') return <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-green-100 text-green-700">Aprobado</span>;
  return <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-red-100 text-red-700">Rechazado</span>;
}

export function RevisorApp() {
  const { usuario, logout } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [cargando, setCargando] = useState(true);
  const [expandido, setExpandido] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalDecision | null>(null);
  const [observacion, setObservacion] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      const token = localStorage.getItem('sc_token');
      const r = await fetch(`${apiUrl}/revisor/tickets`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error();
      const data = await r.json();
      setTickets(data.tickets || []);
    } catch {
      setTickets([]);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const abrirModal = (ticket: Ticket, tipo: Decision) => {
    setObservacion(ticket.observacion || '');
    setError('');
    setModal({ ticket, tipo });
  };

  const guardarDecision = async () => {
    if (!modal) return;
    if (modal.tipo === 'rechazado' && !observacion.trim()) {
      setError('La observación es requerida al rechazar');
      return;
    }
    setGuardando(true);
    try {
      const token = localStorage.getItem('sc_token');
      const r = await fetch(`${apiUrl}/revisor/tickets/${modal.ticket.ticketId}/decision`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision: modal.tipo, observacion }),
      });
      if (!r.ok) { const d = await r.json(); setError(d.error || 'Error'); return; }
      setModal(null);
      cargar();
    } catch {
      setError('Error al guardar');
    } finally {
      setGuardando(false);
    }
  };

  const pendientes = tickets.filter(t => !t.decision);
  const resueltos = tickets.filter(t => t.decision);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-orange-600 rounded-lg flex items-center justify-center">
              <FileText size={15} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-gray-900 text-sm leading-tight">Portal de Revisión</p>
              <p className="text-xs text-gray-500">Agencia Calidad San Juan</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-600 hidden sm:block">{usuario?.nombre}</span>
            <button
              onClick={logout}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
            >
              <LogOut size={15} /> Salir
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {cargando ? (
          <div className="flex justify-center py-16">
            <div className="animate-spin rounded-full h-10 w-10 border-4 border-orange-500 border-t-transparent" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Clock size={36} className="text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">No hay tickets asignados para revisar aún.</p>
          </div>
        ) : (
          <>
            {/* Pendientes */}
            {pendientes.length > 0 && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-3">
                  Pendientes de revisión ({pendientes.length})
                </h2>
                <div className="space-y-3">
                  {pendientes.map(t => (
                    <TicketCard
                      key={t.ticketId}
                      ticket={t}
                      expandido={expandido === t.ticketId}
                      onToggle={() => setExpandido(expandido === t.ticketId ? null : t.ticketId)}
                      onDecision={abrirModal}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Resueltos */}
            {resueltos.length > 0 && (
              <section>
                <h2 className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-3">
                  Revisados ({resueltos.length})
                </h2>
                <div className="space-y-3">
                  {resueltos.map(t => (
                    <TicketCard
                      key={t.ticketId}
                      ticket={t}
                      expandido={expandido === t.ticketId}
                      onToggle={() => setExpandido(expandido === t.ticketId ? null : t.ticketId)}
                      onDecision={abrirModal}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Modal decisión */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="p-6 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 text-lg">
                {modal.tipo === 'aprobado' ? '✓ Aprobar solicitud' : '✕ Rechazar solicitud'}
              </h3>
              <p className="text-sm text-gray-500 mt-1">{modal.ticket.titulo}</p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Observación {modal.tipo === 'rechazado' && <span className="text-red-500">*</span>}
                </label>
                <textarea
                  rows={4}
                  value={observacion}
                  onChange={e => { setObservacion(e.target.value); setError(''); }}
                  placeholder={modal.tipo === 'rechazado' ? 'Indicá el motivo del rechazo...' : 'Observaciones opcionales...'}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none"
                />
                {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
              </div>
            </div>
            <div className="p-6 pt-0 flex gap-3">
              <button
                onClick={() => setModal(null)}
                className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={guardarDecision}
                disabled={guardando}
                className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                  modal.tipo === 'aprobado' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {guardando ? 'Guardando...' : modal.tipo === 'aprobado' ? 'Confirmar aprobación' : 'Confirmar rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TicketCard({
  ticket, expandido, onToggle, onDecision,
}: {
  ticket: Ticket;
  expandido: boolean;
  onToggle: () => void;
  onDecision: (t: Ticket, d: Decision) => void;
}) {
  return (
    <div className={`bg-white rounded-xl border shadow-sm transition-all ${ticket.decision ? 'border-gray-200' : 'border-orange-200'}`}>
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-xs font-mono text-gray-400">#{ticket.numero}</span>
              {estadoBadge(ticket.estado)}
              {decisionBadge(ticket.decision)}
            </div>
            <p className="font-semibold text-gray-900 text-sm leading-snug">{ticket.titulo}</p>
            <p className="text-xs text-gray-500 mt-0.5">{ticket.formulario_programa}</p>
          </div>
          <button onClick={onToggle} className="text-gray-400 hover:text-gray-700 flex-shrink-0 mt-0.5">
            {expandido ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </div>

        {expandido && (
          <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Solicitante</p>
                <p className="font-medium text-gray-800">{ticket.ciudadano_nombre || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">DNI/CUIT</p>
                <p className="font-medium text-gray-800">{ticket.ciudadano_dni || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Email</p>
                <p className="font-medium text-gray-800">{ticket.ciudadano_email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Teléfono</p>
                <p className="font-medium text-gray-800">{ticket.ciudadano_telefono || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Fecha solicitud</p>
                <p className="font-medium text-gray-800">
                  {ticket.fecha_creacion ? new Date(ticket.fecha_creacion).toLocaleDateString('es-AR') : '—'}
                </p>
              </div>
            </div>

            {ticket.decision && ticket.observacion && (
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Tu observación</p>
                <p className="text-sm text-gray-700">{ticket.observacion}</p>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => onDecision(ticket, 'aprobado')}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold bg-green-600 hover:bg-green-700 text-white transition-colors"
              >
                <CheckCircle2 size={15} />
                {ticket.decision === 'aprobado' ? 'Modificar aprobación' : 'Aprobar'}
              </button>
              <button
                onClick={() => onDecision(ticket, 'rechazado')}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors"
              >
                <XCircle size={15} />
                {ticket.decision === 'rechazado' ? 'Modificar rechazo' : 'Rechazar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
