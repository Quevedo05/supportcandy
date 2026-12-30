import { useState } from 'react';
import { Tent, ArrowLeft, ShoppingCart, Package, BarChart2, Loader2, Wallet, Landmark, AlertTriangle, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { InventarioPage } from './InventarioPage';
import { VenderPage } from './VenderPage';
import { ResumenPage } from './ResumenPage';
import { PermisosCarpaProvider, usePermisosCarpa } from './permisosCarpa';
import { CajaProvider, useCaja } from './cajaContext';
import { CajaPage } from './CajaPage';
import { CajasAdminPage } from './CajasAdminPage';
import { fmtDia } from './fechas';

type Seccion = 'vender' | 'inventario' | 'resumen' | 'caja' | 'cajas';

interface CarpaAppProps {
  // Cuando el admin llega desde TicketsApp, recibe este callback para volver
  onVolver?: () => void;
}

export function CarpaApp(props: CarpaAppProps) {
  return (
    <PermisosCarpaProvider>
      <PermisosListos><CajaProvider><CarpaShell {...props} /></CajaProvider></PermisosListos>
    </PermisosCarpaProvider>
  );
}

// Nada se muestra hasta conocer los permisos
function PermisosListos({ children }: { children: React.ReactNode }) {
  const { cargado } = usePermisosCarpa();
  if (!cargado) return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-emerald-600" size={32} /></div>;
  return <>{children}</>;
}

function CarpaShell({ onVolver }: CarpaAppProps) {
  const { puede } = usePermisosCarpa();
  const { caja } = useCaja();
  const { usuario, logout } = useAuth();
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
            {puede('cajas_operar') && navBtn('caja', 'Caja', Wallet)}
            {puede('cajas_ver_todas') && navBtn('cajas', 'Cajas', Landmark)}
          </div>

          {/* Usuario + Volver (solo admin) */}
          <div className="flex items-center gap-3">
            <span className="text-sm text-white">{usuario?.nombre}</span>
            <button
              onClick={logout}
              title="Cerrar sesión"
              data-testid="boton-salir"
              className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-medium rounded-lg transition duration-200 border border-white/20"
            >
              <LogOut size={18} />
              <span>Salir</span>
            </button>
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
        {caja?.de_dia_anterior && seccion !== 'caja' && (
          <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-center gap-2" data-testid="aviso-caja-vieja">
            <AlertTriangle size={18} className="shrink-0" />
            <span>La caja del {fmtDia(caja.dia)} sigue abierta. Cerrala para empezar una nueva.</span>
            <button onClick={() => setSeccion('caja')} className="ml-auto font-medium underline">Ir a Caja</button>
          </div>
        )}
        {seccion === 'inventario' && <InventarioPage />}
        {seccion === 'vender' && <VenderPage />}
        {seccion === 'resumen' && <ResumenPage />}
        {seccion === 'caja' && <CajaPage />}
        {seccion === 'cajas' && <CajasAdminPage />}
      </main>
    </div>
  );
}
