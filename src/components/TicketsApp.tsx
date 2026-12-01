import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { FormulariosProvider } from '../context/FormulariosContext';
import { EtapasProvider } from '../context/EtapasContext';
import AgenciaCalidadDashboard from '../AgenciaCalidadDashboard';
import { AdminPanel } from './AdminPanel';
import { FormulariosPanel } from './FormulariosPanel';
import { CreditosPanel } from './CreditosPanel';
import { NavBar } from './NavBar';
import { Header } from './Header';

type Seccion = 'dashboard' | 'formularios' | 'creditos' | 'admin';

function TicketsAppContent() {
  const { usuario } = useAuth();
  const [seccionActiva, setSeccionActiva] = useState<Seccion>('dashboard');

  // Renderizar contenido según sección
  const renderContenido = () => {
    switch (seccionActiva) {
      case 'formularios':
        return <FormulariosPanel />;
      case 'creditos':
        return <CreditosPanel />;
      case 'admin':
        return (usuario?.rol === 'admin' || usuario?.rol === 'dev') ? <AdminPanel /> : <AgenciaCalidadDashboard />;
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
