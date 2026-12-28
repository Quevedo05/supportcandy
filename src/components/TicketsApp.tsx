import { useState, lazy, Suspense } from 'react';
import { useAuth } from '../context/AuthContext';
import { FormulariosProvider } from '../context/FormulariosContext';
import { EtapasProvider } from '../context/EtapasContext';
import AgenciaCalidadDashboard from '../AgenciaCalidadDashboard';
import { AdminPanel } from './AdminPanel';
import { FormulariosPanel } from './FormulariosPanel';
import { CreditosPanel } from './CreditosPanel';
import { NavBar } from './NavBar';
import { Header } from './Header';

const CarpaApp = lazy(() => import('../modules/carpa/CarpaApp').then(m => ({ default: m.CarpaApp })));

type Seccion = 'dashboard' | 'formularios' | 'creditos' | 'admin' | 'carpa';

function TicketsAppContent() {
  const { usuario } = useAuth();
  const [seccionActiva, setSeccionActiva] = useState<Seccion>('dashboard');

  const esAdmin = usuario?.rol === 'admin' || usuario?.rol === 'dev';

  // Cuando el admin entra a Carpa, CarpaApp toma la pantalla completa
  if (seccionActiva === 'carpa' && esAdmin) {
    return (
      <Suspense fallback={null}>
        <CarpaApp onVolver={() => setSeccionActiva('dashboard')} />
      </Suspense>
    );
  }

  const renderContenido = () => {
    switch (seccionActiva) {
      case 'formularios':
        return <FormulariosPanel />;
      case 'creditos':
        return <CreditosPanel />;
      case 'admin':
        return esAdmin ? <AdminPanel /> : <AgenciaCalidadDashboard />;
      case 'dashboard':
      default:
        return <AgenciaCalidadDashboard />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <Header />
      <NavBar seccionActiva={seccionActiva} onSeccionChange={setSeccionActiva} />
      <div className="flex-1 p-6">
        {renderContenido()}
      </div>
    </div>
  );
}

export function TicketsApp() {
  return (
    <FormulariosProvider>
      <EtapasProvider>
        <TicketsAppContent />
      </EtapasProvider>
    </FormulariosProvider>
  );
}
