import { useState } from 'react';
import { Tent, ArrowLeft, ShoppingCart, Package, BarChart2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

type Seccion = 'vender' | 'inventario' | 'resumen';

interface CarpaAppProps {
  // Cuando el admin llega desde TicketsApp, recibe este callback para volver
  onVolver?: () => void;
}

export function CarpaApp({ onVolver }: CarpaAppProps) {
  const { usuario } = useAuth();
  const [seccion, setSeccion] = useState<Seccion>('vender');

  const esAdmin = usuario?.rol === 'admin' || usuario?.rol === 'dev';

  const navBtn = (s: Seccion, label: string, Icon: React.ElementType) => (
    <button
      onClick={() => setSeccion(s)}
      className={[
        'flex items-center gap-2 px-4 py-2 font-medium rounded-lg transition duration-200 backdrop-blur border',
        seccion === s
          ? 'bg-white/30 text-white border-white/40'
          : 'bg-white/10 hover:bg-white/20 text-white border-white/20',
      ].join(' ')}
    >
      <Icon size={18} />
      <span>{label}</span>
    </button>
  );

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* NavBar propio de Carpa */}
      <nav className="bg-emerald-800 px-6 py-4 shadow-lg">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-4">
            <div className="bg-white/10 p-2 rounded-lg backdrop-blur">
              <Tent size={24} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Carpa</h1>
              <p className="text-xs text-emerald-100">Agencia Calidad San Juan</p>
            </div>
          </div>

          {/* Secciones */}
          <div className="flex gap-2">
            {navBtn('vender', 'Vender', ShoppingCart)}
            {navBtn('inventario', 'Inventario', Package)}
            {navBtn('resumen', 'Resumen', BarChart2)}
          </div>

          {/* Usuario + Volver (solo admin) */}
          <div className="flex items-center gap-3">
            <span className="text-sm text-white">{usuario?.nombre}</span>
            {esAdmin && onVolver && (
              <button
                onClick={onVolver}
                className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-medium rounded-lg transition duration-200 border border-white/20"
              >
                <ArrowLeft size={18} />
                <span>Volver a Tickets</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Contenido — Fases 3-5 */}
      <main className="flex-1 p-6 flex items-center justify-center">
        <div className="text-center text-gray-400">
          <Tent size={48} className="mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">
            {seccion === 'vender' && 'Pantalla de ventas — Fase 4'}
            {seccion === 'inventario' && 'Inventario — Fase 3'}
            {seccion === 'resumen' && 'Resumen — Fase 5'}
          </p>
          <p className="text-sm mt-1">Esta sección se implementa en la siguiente fase.</p>
        </div>
      </main>
    </div>
  );
}
