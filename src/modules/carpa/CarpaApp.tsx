import { useState } from 'react';
import { Tent, ArrowLeft, ShoppingCart, Package, BarChart2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { InventarioPage } from './InventarioPage';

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

      {/* Contenido */}
      <main className="flex-1 p-6 overflow-auto">
        {seccion === 'inventario' && <InventarioPage />}
        {seccion === 'vender' && (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <Tent size={48} className="mb-4 opacity-30" />
            <p className="text-lg font-medium">Pantalla de ventas — Fase 4</p>
          </div>
        )}
        {seccion === 'resumen' && (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <BarChart2 size={48} className="mb-4 opacity-30" />
            <p className="text-lg font-medium">Resumen — Fase 5</p>
          </div>
        )}
      </main>
    </div>
  );
}
