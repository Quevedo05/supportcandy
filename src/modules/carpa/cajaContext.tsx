import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePermisosCarpa } from './permisosCarpa';
import type { MedioPago } from './carpa.types';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;
export const authHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('sc_token')}` });

export interface Retiro { id: number; monto: number; motivo: string; fecha: string }
type PorMedio = Record<MedioPago, { total: number; ventas: number }>;

// La caja abierta. Quien no puede ver totales (operativo) recibe solo lo básico: nada del efectivo esperado.
export interface CajaActual {
  id: number; evento_id: number; estado: 'abierta' | 'cerrada'; dia: string;
  nombre_apertura: string; abierta_en: string; efectivo_base: number; de_dia_anterior: boolean;
  cantidad_ventas?: number; retiros?: Retiro[];
  efectivo_esperado?: number; por_medio?: PorMedio; total_ventas?: number; total_retiros?: number;
}

// Una caja con todos los datos (pantalla Cajas y resultado del cierre)
export interface CajaCompleta {
  id: number; evento_id: number; evento_nombre?: string; estado: 'abierta' | 'cerrada'; dia: string;
  nombre_apertura: string; abierta_en: string; efectivo_base: number; veces_reabierta: number;
  cerrada_en: string | null; nombre_cierre: string | null;
  por_medio: PorMedio; total_ventas: number; total_retiros: number; efectivo_esperado: number;
  efectivo_contado: number | null; diferencia: number | null; observacion_cierre: string | null;
  // Solo en la pantalla Cajas (admin)
  primer_conteo?: { efectivo_contado: number; nombre: string | null; fecha: string } | null; cantidad_conteos?: number; conteo_cambio?: boolean;
}

interface Ctx { caja: CajaActual | null; cargando: boolean; recargar: () => Promise<void> }
const CajaContext = createContext<Ctx>({ caja: null, cargando: true, recargar: async () => {} });

export function CajaProvider({ children }: { children: ReactNode }) {
  const { puede } = usePermisosCarpa();
  const operaCaja = puede('cajas_operar');
  const [caja, setCaja] = useState<CajaActual | null>(null);
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    if (!operaCaja) { setCaja(null); setCargando(false); return; }
    try {
      const r = await fetch(`${API}/carpa/cajas/actual`, { headers: authHeaders() });
      const d = await r.json();
      setCaja(r.ok ? (d.caja ?? null) : null);
    } catch { /* sin conexión: se conserva lo último */ }
    finally { setCargando(false); }
  }, [operaCaja]);

  useEffect(() => { recargar(); }, [recargar]);
  return <CajaContext.Provider value={{ caja, cargando, recargar }}>{children}</CajaContext.Provider>;
}
export const useCaja = () => useContext(CajaContext);
